/* Moving silage baler for the calculator. Drawn with the anatomy kit; parts shared with the still drawing. */
(function () {
"use strict";
var k = (function () {
const AZIMUTH = 45;
const ELEVATION = 30;
const SHADES = 4;
const RADIANS = Math.PI / 180;
const UNIT = Math.sqrt(1.6);
function cameraOf({ scale, azimuth = AZIMUTH, elevation = ELEVATION }) {
    const a = azimuth * RADIANS;
    const e = elevation * RADIANS;
    return { sinA: Math.sin(a), cosA: Math.cos(a), sinE: Math.sin(e), cosE: Math.cos(e), k: scale * UNIT };
}
function iso([x, y, z], projection) {
    const { origin } = projection;
    const { sinA, cosA, sinE, cosE, k } = cameraOf(projection);
    return [origin[0] + (x * sinA - y * cosA) * k, origin[1] + ((x * cosA + y * sinA) * sinE - z * cosE) * k];
}
function towardViewer(projection) {
    const { sinA, cosA } = cameraOf(projection);
    return [cosA, sinA];
}
function depthOf([x, y, z], projection) {
    const { sinA, cosA, sinE, cosE } = cameraOf(projection);
    return (x * cosA + y * sinA) * cosE + z * sinE;
}
const tenth = (value) => {
    const text = (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "");
    return text === "-0" ? "0" : text;
};
function pathOf(points, closed = false) {
    if (!points.length)
        return "";
    return points.map(([x, y], at) => `${at ? "L" : "M"}${tenth(x)} ${tenth(y)}`).join("") + (closed ? "Z" : "");
}
const joinPaths = (paths) => paths.filter(Boolean).join("");
function roundedPlan({ x, y, w, d, r }, steps = 8) {
    const radius = Math.max(0, Math.min(r, w / 2, d / 2));
    const corners = [
        [x + w - radius, y + radius, -90],
        [x + w - radius, y + d - radius, 0],
        [x + radius, y + d - radius, 90],
        [x + radius, y + radius, 180],
    ];
    const out = [];
    for (const [cx, cy, start] of corners) {
        const count = radius > 0 ? steps : 0;
        for (let step = 0; step <= count; step++) {
            const angle = (start + (count ? (90 * step) / count : 45)) * RADIANS;
            out.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
        }
    }
    return out;
}
function signedArea(points) {
    let area = 0;
    for (let index = 0; index < points.length; index++) {
        const [ax, ay] = points[index];
        const [bx, by] = points[(index + 1) % points.length];
        area += ax * by - bx * ay;
    }
    return area / 2;
}
const oriented = (points) => (signedArea(points) < 0 ? [...points].reverse() : points);
function convexHull(points) {
    const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (sorted.length < 3)
        return sorted;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const point of sorted) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0)
            lower.pop();
        lower.push(point);
    }
    const upper = [];
    for (let index = sorted.length - 1; index >= 0; index--) {
        const point = sorted[index];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0)
            upper.pop();
        upper.push(point);
    }
    return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
function runsOf(flags, want) {
    const count = flags.length;
    const runs = [];
    const start = flags.findIndex((flag, index) => flag !== flags[(index + count - 1) % count]);
    if (start < 0)
        return flags[0] === want ? [Array.from({ length: count + 1 }, (_, index) => index % count)] : [];
    let run = null;
    for (let step = 0; step < count; step++) {
        const index = (start + step) % count;
        if (flags[index] === want) {
            if (!run)
                run = [index];
            run.push((index + 1) % count);
        }
        else if (run) {
            runs.push(run);
            run = null;
        }
    }
    if (run)
        runs.push(run);
    return runs;
}
function extrude(ring, z, height, projection, options = {}) {
    const convex = options.convex ?? true;
    const count = ring.length;
    const counter = signedArea(ring) > 0;
    const [vx, vy] = towardViewer(projection);
    const { sinA, cosA } = cameraOf(projection);
    const normals = ring.map(([ax, ay], index) => {
        const [bx, by] = ring[(index + 1) % count];
        const dx = bx - ax;
        const dy = by - ay;
        const length = Math.hypot(dx, dy) || 1;
        return (counter ? [dy / length, -dx / length] : [-dy / length, dx / length]);
    });
    const facing = normals.map(([nx, ny]) => nx * vx + ny * vy > 1e-9);
    const top = ring.map(([x, y]) => iso([x, y, z + height], projection));
    const bottom = ring.map(([x, y]) => iso([x, y, z], projection));
    const outline = [];
    const crease = [];
    for (const run of runsOf(facing, false))
        outline.push(pathOf(run.map((index) => top[index])));
    for (const run of runsOf(facing, true)) {
        crease.push(pathOf(run.map((index) => top[index])));
        if (height > 0)
            outline.push(pathOf(run.map((index) => bottom[index])));
    }
    if (height > 0) {
        for (let index = 0; index < count; index++) {
            if (facing[(index + count - 1) % count] !== facing[index])
                outline.push(pathOf([top[index], bottom[index]]));
        }
    }
    let fill;
    if (convex) {
        fill = pathOf(convexHull([...top, ...bottom]), true);
    }
    else {
        const parts = [pathOf(oriented(top), true), pathOf(oriented(bottom), true)];
        for (let index = 0; index < count; index++) {
            if (!facing[index])
                continue;
            const next = (index + 1) % count;
            parts.push(pathOf(oriented([top[index], top[next], bottom[next], bottom[index]]), true));
        }
        fill = parts.join("");
    }
    const buckets = Array.from({ length: SHADES }, () => []);
    if (height > 0) {
        const [lx, ly] = [-sinA, cosA];
        for (let index = 0; index < count; index++) {
            if (!facing[index])
                continue;
            const [nx, ny] = normals[index];
            const lit = (nx * lx + ny * ly + 1) / 2;
            const shade = Math.min(SHADES - 1, Math.max(0, Math.floor(lit * SHADES)));
            const next = (index + 1) % count;
            buckets[shade].push(pathOf(oriented([top[index], top[next], bottom[next], bottom[index]]), true));
        }
    }
    let bevel;
    if (options.bevel && options.bevel > 0) {
        const by = options.bevel;
        const inset = ring.map(([x, y], index) => {
            const [ax, ay] = normals[(index + count - 1) % count];
            const [bx, by2] = normals[index];
            const mx = ax + bx;
            const my = ay + by2;
            const length = Math.hypot(mx, my) || 1;
            return [x - (mx / length) * by, y - (my / length) * by];
        });
        const insetTop = inset.map(([x, y]) => iso([x, y, z + height], projection));
        bevel = runsOf(facing, true)
            .map((run) => pathOf([top[run[0]], ...run.slice(1, -1).map((index) => insetTop[index]), top[run[run.length - 1]]]))
            .join("");
    }
    return {
        fill,
        outline: outline.join(""),
        crease: crease.join(""),
        top: pathOf(oriented(top), true),
        shades: buckets.map((paths) => paths.join("")),
        bevel,
    };
}
const ringOf = (plan, steps = 8) => roundedPlan(plan, steps);
function slabOf(plan, z, height, projection, steps = 8, bevel = 0) {
    return extrude(ringOf(plan, steps), z, height, projection, { convex: true, bevel });
}
function circleRing(cx, cy, radius, steps = 40) {
    return Array.from({ length: steps }, (_, step) => {
        const angle = (step / steps) * Math.PI * 2;
        return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
    });
}
function cylinder(cx, cy, radius, z, height, projection, steps = 32, bevel = 0) {
    return extrude(circleRing(cx, cy, radius, steps), z, height, projection, { convex: true, bevel });
}
const insetPlan = ({ x, y, w, d, r }, by) => ({ x: x + by, y: y + by, w: w - by * 2, d: d - by * 2, r: Math.max(0, r - by) });
function onTop(points, z, projection, closed = false) {
    return pathOf(points.map(([x, y]) => iso([x, y, z], projection)), closed);
}
const planOutline = (plan, z, projection, steps = 8) => onTop(ringOf(plan, steps), z, projection, true);
const lineOnTop = (from, to, z, projection) => onTop([from, to], z, projection);
const segment = (from, to, projection) => pathOf([iso(from, projection), iso(to, projection)]);
const rise = (at, from, to, projection) => segment([at[0], at[1], from], [at[0], at[1], to], projection);
const ring = (cx, cy, radius, z, projection, steps = 40) => onTop(circleRing(cx, cy, radius, steps), z, projection, true);
const pointsAt = (points, projection) => points.map((point) => iso(point, projection));
function dotGrid(x, y, columns, rows, gap, z, projection) {
    const dots = [];
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++)
            dots.push(iso([x + column * gap, y + row * gap, z], projection));
    }
    return dots;
}
function corners({ x, y, w, d }, inset = 0) {
    return [
        [x + inset, y + inset],
        [x + w - inset, y + inset],
        [x + inset, y + d - inset],
        [x + w - inset, y + d - inset],
    ];
}
function boxCorners({ x, y, w, d }, z0, z1) {
    const out = [];
    for (const px of [x, x + w])
        for (const py of [y, y + d])
            for (const z of [z0, z1])
                out.push([px, py, z]);
    return out;
}
function knurl(cx, cy, radius, z0, z1, count, projection, inset = 0.4) {
    const [vx, vy] = towardViewer(projection);
    const lines = [];
    for (let index = 0; index < count; index++) {
        const angle = (index / count) * Math.PI * 2;
        const nx = Math.cos(angle);
        const ny = Math.sin(angle);
        if (nx * vx + ny * vy < 0.15)
            continue;
        lines.push(segment([cx + radius * nx, cy + radius * ny, z0 + inset], [cx + radius * nx, cy + radius * ny, z1 - inset], projection));
    }
    return lines.join("");
}
function sideArc(cx, cy, radius, z, projection, steps = 24) {
    const [vx, vy] = towardViewer(projection);
    const facing = Math.atan2(vy, vx);
    const points = [];
    for (let step = 0; step <= steps; step++) {
        const angle = facing - Math.PI / 2 + (step / steps) * Math.PI;
        points.push(iso([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), z], projection));
    }
    return pathOf(points);
}
function ringSeam(ring, z, projection) {
    const count = ring.length;
    const counter = signedArea(ring) > 0;
    const [vx, vy] = towardViewer(projection);
    const facing = ring.map(([ax, ay], index) => {
        const [bx, by] = ring[(index + 1) % count];
        const dx = bx - ax;
        const dy = by - ay;
        const [nx, ny] = counter ? [dy, -dx] : [-dy, dx];
        return nx * vx + ny * vy > 1e-9;
    });
    return runsOf(facing, true).map((run) => pathOf(run.map((index) => iso([ring[index][0], ring[index][1], z], projection)))).join("");
}
const sideSeam = (plan, z, projection, steps = 8) => ringSeam(ringOf(plan, steps), z, projection);
function sideRing(center, radius, axis, projection, steps = 20) {
    const [px, py, pz] = center;
    const points = [];
    for (let step = 0; step < steps; step++) {
        const angle = (step / steps) * Math.PI * 2;
        const u = radius * Math.cos(angle);
        const v = radius * Math.sin(angle);
        points.push(iso(axis === "x" ? [px, py + u, pz + v] : [px + u, py, pz + v], projection));
    }
    return pathOf(points, true);
}
function coil(from, to, center, radius, turns, axis, projection, perTurn = 16) {
    const count = Math.max(1, Math.round(turns * perTurn));
    const back = [];
    const front = [];
    let run = [];
    let near = null;
    for (let index = 0; index <= count; index++) {
        const share = index / count;
        const angle = share * turns * Math.PI * 2;
        const u = radius * Math.cos(angle);
        const v = radius * Math.sin(angle);
        const along = from + (to - from) * share;
        const point = axis === "x" ? [along, center[0] + u, center[1] + v] : [center[0] + u, along, center[1] + v];
        const normal = axis === "x" ? [0, Math.cos(angle), Math.sin(angle)] : [Math.cos(angle), 0, Math.sin(angle)];
        const facing = depthOf(normal, projection) > 0;
        const flat = iso(point, projection);
        if (near === null)
            near = facing;
        if (facing !== near) {
            run.push(flat);
            (near ? front : back).push(pathOf(run));
            run = [flat];
            near = facing;
            continue;
        }
        run.push(flat);
    }
    if (run.length > 1)
        (near ? front : back).push(pathOf(run));
    return { back: back.join(""), front: front.join("") };
}
function topTicks(from, to, step, every, edge, z, lengths, projection, axis = "x") {
    const minor = [];
    const major = [];
    const first = Math.ceil(from / step) * step;
    for (let at = first, index = Math.round(first / step); at <= to + 1e-9; at += step, index++) {
        const big = index % every === 0;
        const length = big ? lengths[1] : lengths[0];
        const a = axis === "x" ? [at, edge] : [edge, at];
        const b = axis === "x" ? [at, edge + length] : [edge + length, at];
        (big ? major : minor).push(lineOnTop(a, b, z, projection));
    }
    return { minor: minor.join(""), major: major.join("") };
}
function sideTicks(from, to, step, every, face, top, lengths, projection, axis = "x") {
    const minor = [];
    const major = [];
    const first = Math.ceil(from / step) * step;
    for (let at = first, index = Math.round(first / step); at <= to + 1e-9; at += step, index++) {
        const big = index % every === 0;
        const length = big ? lengths[1] : lengths[0];
        const a = axis === "x" ? [at, face, top] : [face, at, top];
        const b = axis === "x" ? [at, face, top - length] : [face, at, top - length];
        (big ? major : minor).push(segment(a, b, projection));
    }
    return { minor: minor.join(""), major: major.join("") };
}
function radialTicks(cx, cy, radius, count, every, z, lengths, projection, from = 0, span = Math.PI * 2) {
    const minor = [];
    const major = [];
    const closed = Math.abs(span - Math.PI * 2) < 1e-9;
    const steps = closed ? count : count + 1;
    for (let index = 0; index < steps; index++) {
        const angle = from + (index / count) * span;
        const big = index % every === 0;
        const inner = radius - (big ? lengths[1] : lengths[0]);
        const sx = Math.sin(angle);
        const sy = -Math.cos(angle);
        (big ? major : minor).push(lineOnTop([cx + sx * inner, cy + sy * inner], [cx + sx * radius, cy + sy * radius], z, projection));
    }
    return { minor: minor.join(""), major: major.join("") };
}
const haloOf = (plan, z, height, projection) => slabOf(plan, z, height, projection).fill;
function axisVector(projection, [dx, dy, dz]) {
    const origin = iso([0, 0, 0], projection);
    const moved = iso([dx, dy, dz], projection);
    return [moved[0] - origin[0], moved[1] - origin[1]];
}
const fine = (value) => Math.round(value * 100) / 100;
function translateAlong(projection, by) {
    const [x, y] = axisVector(projection, by);
    return `translate(${fine(x)} ${fine(y)})`;
}
const thousandth = (value) => Math.round(value * 1000) / 1000;
function axesAt(at, z, projection) {
    const origin = iso([at[0], at[1], z], projection);
    const along = (point) => {
        const [px, py] = iso(point, projection);
        return [px - origin[0], py - origin[1]];
    };
    return { origin, x: along([at[0] + 1, at[1], z]), y: along([at[0], at[1] + 1, z]), z: along([at[0], at[1], z + 1]) };
}
const matrixOf = (u, v, origin) => `matrix(${thousandth(u[0])} ${thousandth(u[1])} ${thousandth(v[0])} ${thousandth(v[1])} ${thousandth(origin[0])} ${thousandth(origin[1])})`;
function holdStill(element, [dx, dy]) {
    const text = dx || dy ? `translate(${-dx} ${-dy})` : "";
    element.querySelectorAll("[data-hold]").forEach((node) => (text ? node.setAttribute("transform", text) : node.removeAttribute("transform")));
}
function topMatrix(at, z, projection, along = "x") {
    const { origin, x, y } = axesAt(at, z, projection);
    return along === "x" ? matrixOf(x, y, origin) : matrixOf([-y[0], -y[1]], x, origin);
}
function sideMatrix(at, z, projection, face) {
    const { origin, x, y, z: up } = axesAt(at, z, projection);
    const down = [-up[0], -up[1]];
    return face === "left" ? matrixOf(x, down, origin) : matrixOf([-y[0], -y[1]], down, origin);
}
function screenRise(height, projection) {
    const { cosE, k } = cameraOf(projection);
    return height * cosE * k;
}
function fitProjection(points, width, height, { pad = 24, headroom = 0, azimuth = AZIMUTH, elevation = ELEVATION } = {}) {
    const unit = { origin: [0, 0], scale: 1, azimuth, elevation };
    const flat = points.map((point) => iso(point, unit));
    const xs = flat.map(([x]) => x);
    const ys = flat.map(([, y]) => y);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const up = Math.min(...ys);
    const down = Math.max(...ys);
    const scale = Math.min((width - pad * 2) / (right - left), (height - pad * 2 - headroom) / (down - up));
    return {
        origin: [width / 2 - ((left + right) / 2) * scale, headroom + (height - headroom) / 2 - ((up + down) / 2) * scale],
        scale,
        azimuth,
        elevation,
    };
}
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrs = (pairs) => Object.entries(pairs)
    .filter(([, value]) => value !== undefined && value !== false)
    .map(([key, value]) => ` ${key}="${escape(String(value))}"`)
    .join("");
function solidSvg(paths, { tone = "hi", crease = "faint", halo = false, lit = false, flat = false, className, inner = "" } = {}) {
    const parts = [];
    if (halo)
        parts.push(`<path class="iso-halo" d="${paths.fill}"/>`);
    parts.push(`<path class="iso-fill" d="${paths.fill}"/>`);
    if (!flat) {
        paths.shades.forEach((d, shade) => {
            if (d)
                parts.push(`<path class="iso-shade" data-shade="${shade}" d="${d}"/>`);
        });
        parts.push(`<path class="iso-top" d="${paths.top}"/>`);
    }
    if (crease !== "none" && paths.crease)
        parts.push(`<path class="iso-line iso-crease" data-tone="${crease}" d="${paths.crease}"/>`);
    if (crease !== "none" && paths.bevel)
        parts.push(`<path class="iso-line iso-bevel" data-tone="${crease}" d="${paths.bevel}"/>`);
    if (inner)
        parts.push(inner);
    parts.push(`<path class="iso-line iso-edge" data-tone="${tone}" d="${paths.outline}"/>`);
    return `<g${attrs({ class: className ? `iso-solid ${className}` : "iso-solid", "data-lit": lit ? "" : undefined, "data-seamless": paths.seamless ? "" : undefined })}>${parts.join("")}</g>`;
}
function lineSvg(d, { tone = "lo", dotted = false, dashed = false, flow = false, className, free } = {}) {
    if (!d)
        return "";
    return `<path${attrs({
        class: className ? `iso-line ${className}` : "iso-line",
        "data-tone": tone,
        "data-free": free === true ? "" : free || undefined,
        "data-dotted": dotted ? "" : undefined,
        "data-dashed": dashed ? "" : undefined,
        "data-flow": flow ? "" : undefined,
        d,
    })}/>`;
}
function dotsSvg(points, { size = 0.5, tone = "mid", pulse = false } = {}) {
    const dots = points
        .map(([x, y, alpha], index) => `<circle cx="${tenth(x)}" cy="${tenth(y)}" r="${size}"${alpha !== undefined && alpha < 1 ? ` fill-opacity="${Math.max(0, alpha).toFixed(2)}"` : ""}${pulse ? ` data-pulse="" style="--pulse-at:${(index * 137) % 1600}ms"` : ""}/>`)
        .join("");
    return `<g class="iso-dots" data-tone="${tone}">${dots}</g>`;
}
function fadedSvg(list, style = {}) {
    const groups = new Map();
    for (const entry of list) {
        const [d, alpha] = Array.isArray(entry) ? entry : [entry.d, entry.alpha];
        if (!d || !(alpha > 0.02))
            continue;
        const level = Math.min(1, Math.round(alpha * 20) / 20);
        groups.set(level, (groups.get(level) ?? "") + d);
    }
    return [...groups].map(([alpha, d]) => (alpha >= 1 ? lineSvg(d, style) : `<g opacity="${alpha.toFixed(2)}">${lineSvg(d, style)}</g>`)).join("");
}
function fadeLineSvg(points, { fade = [0, 0], tone = "lo", className, stops = 6 } = {}) {
    if (points.length < 2)
        return "";
    const ease = (t) => t * t * (3 - 2 * t);
    const hashOf = (text) => {
        let hash = 2166136261;
        for (let index = 0; index < text.length; index++)
            hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
        return (hash >>> 0).toString(36);
    };
    const lengths = [0];
    for (let index = 1; index < points.length; index++)
        lengths.push(lengths[index - 1] + Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]));
    const at = (length) => {
        let index = 1;
        while (index < points.length - 1 && lengths[index] < length)
            index++;
        const span = lengths[index] - lengths[index - 1] || 1;
        const t = Math.max(0, Math.min(1, (length - lengths[index - 1]) / span));
        return [points[index - 1][0] + (points[index][0] - points[index - 1][0]) * t, points[index - 1][1] + (points[index][1] - points[index - 1][1]) * t];
    };
    const pieceOf = (from, to) => [at(from), ...points.filter((_, index) => lengths[index] > from + 1e-6 && lengths[index] < to - 1e-6), at(to)];
    const total = lengths[lengths.length - 1];
    if (total < 1e-6)
        return "";
    let [start, end] = Array.isArray(fade) ? fade : [fade, fade];
    if (start + end > total) {
        const share = total / (start + end);
        start *= share;
        end *= share;
    }
    const paint = `var(--anatomy-${tone})`;
    const ramp = (piece, rising) => {
        const d = pathOf(piece);
        const [x1, y1] = piece[0];
        const [x2, y2] = piece[piece.length - 1];
        const id = `iso-fade-${hashOf(`${d}|${tone}|${rising}`)}`;
        const marks = Array.from({ length: stops + 1 }, (_, index) => {
            const t = index / stops;
            const alpha = ease(rising ? t : 1 - t);
            return `<stop offset="${t.toFixed(3)}" stop-opacity="${alpha.toFixed(3)}" style="stop-color:${paint}"/>`;
        }).join("");
        const gradient = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${tenth(x1)}" y1="${tenth(y1)}" x2="${tenth(x2)}" y2="${tenth(y2)}">${marks}</linearGradient>`;
        return `<defs>${gradient}</defs><path${attrs({ class: className ? `iso-line ${className}` : "iso-line", "data-tone": tone, "data-free": rising ? "start" : "end", d, style: `stroke:url(#${id})` })}/>`;
    };
    const parts = [];
    if (start > 0.05)
        parts.push(ramp(pieceOf(0, start), true));
    if (total - end - start > 0.05)
        parts.push(lineSvg(pathOf(pieceOf(start, total - end)), { tone, className }));
    if (end > 0.05)
        parts.push(ramp(pieceOf(total - end, total), false));
    return `<g class="iso-fade">${parts.join("")}</g>`;
}
function wireSvg(from, to, { via = [], tone = "lo", dotted = false, dashed = false, flow = false, ends = "both", size = 1.2 } = {}) {
    const d = pathOf([from, ...via, to]);
    const end = ([x, y]) => `<circle class="iso-wire-end" cx="${tenth(x)}" cy="${tenth(y)}" r="${size}"/>`;
    return `<g class="iso-wire" data-tone="${tone}">${lineSvg(d, { tone, dotted, dashed, flow })}${ends === "both" || ends === "from" ? end(from) : ""}${ends === "both" || ends === "to" ? end(to) : ""}</g>`;
}
function faceTextSvg(transform, text, { size = 3, tone = "mid", anchor = "start" } = {}) {
    return `<text class="iso-face-text" data-tone="${tone}" transform="${transform}" font-size="${size}" text-anchor="${anchor}">${escape(text)}</text>`;
}
function groupSvg(children, extra = {}) {
    return `<g${attrs(extra)}>${Array.isArray(children) ? children.join("") : children}</g>`;
}
function figureSvg({ width, height, label, body, standalone = false, className }) {
    const style = standalone ? `<style>${ISO_CSS}</style>` : "";
    return `<svg${attrs({
        xmlns: "http://www.w3.org/2000/svg",
        class: `iso-svg${standalone ? " iso" : ""}${className ? ` ${className}` : ""}`,
        "data-theme": standalone || undefined,
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        "aria-label": label,
    })}>${style}${Array.isArray(body) ? body.join("") : body}</svg>`;
}
function swatchSvg(mark) {
    if (mark === "raised" || mark === "flat" || mark === "lit") {
        const body = mark === "flat" ? "M2 6.5 8 3.5 14 6.5 8 9.5Z" : "M2 4.5 8 1.5 14 4.5 14 6 8 9 2 6Z";
        const crease = mark === "flat" ? "" : `<path class="iso-swatch-crease" d="M2 4.5 8 7.5 14 4.5"/>`;
        return `<svg class="iso-swatch" data-mark="${mark}" viewBox="0 0 16 10" aria-hidden="true"><path d="${body}"/>${crease}</svg>`;
    }
    return `<svg class="iso-swatch" data-mark="${mark}" viewBox="0 0 16 10" aria-hidden="true"><path d="M1.5 5h13"/></svg>`;
}
function plateHtml({ fig, title, hint, readout = "", keys = [], caption, body }) {
    const corner = (name, text, extra = "") => `<span class="iso-plate-corner" data-corner="${name}"${extra}>${escape(text)}</span>`;
    const legend = keys.length || caption
        ? `<figcaption class="iso-legend">${keys.length ? `<span class="iso-keys">${keys.map((key) => `<span class="iso-key">${swatchSvg(key.mark)}${escape(key.label)}</span>`).join("")}</span>` : ""}${caption ? `<span class="iso-caption">${escape(caption)}</span>` : ""}</figcaption>`
        : "";
    return `<figure class="iso-figure"><div class="iso-plate"><div class="iso-plate-corners" aria-hidden="true">${corner("fig", fig)}${title ? corner("title", title) : ""}${hint ? corner("hint", hint) : ""}${corner("readout", readout, " data-readout")}</div>${body}</div>${legend}</figure>`;
}
function pageHtml({ title, theme = "dark", body, script = "", width = 650 }) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title><style>${ISO_CSS}${PAGE_CSS.replace("__WIDTH__", String(width))}</style></head><body class="iso" data-theme="${theme}"><main class="iso-page">${body}</main>${script ? `<script type="module">${script.replace(/<\/(script)/gi, "<\\/$1")}</script>` : ""}</body></html>`;
}
const PAGE_CSS = `
*{box-sizing:border-box}
html{color-scheme:dark}
body[data-theme="light"]{color-scheme:light}
body{margin:0;background:var(--anatomy-page);color:var(--anatomy-text);font:14px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.iso-page{width:min(__WIDTH__px,100% - 32px);margin:64px auto 96px}
`;
const ISO_CSS = `
.iso{
  --anatomy-page:#0b0b0b;--anatomy-card:#131313;--anatomy-text:#a3a3a3;--anatomy-strong:#e6e6e6;--anatomy-muted:#6e6e6e;
  --anatomy-paper:#131313;--anatomy-face:#1b1b1b;--anatomy-top:#1c1c1c;
  --anatomy-shade-0:#0f0f0f;--anatomy-shade-1:#121212;--anatomy-shade-2:#151515;--anatomy-shade-3:#181818;
  --anatomy-lit-top:#262626;--anatomy-lit-shade:#1d1d1d;
  --anatomy-hi:#d4d4d4;--anatomy-mid:#6a6a6a;--anatomy-lo:#3e3e3e;--anatomy-faint:#2a2a2a;--anatomy-lit:#ffffff;
  --anatomy-halo:#050505;--anatomy-halo-opacity:.9;--anatomy-dot:#e6e6e6;
  --anatomy-red:#ff6b6b;--anatomy-green:#6be0a0;--anatomy-blue:#6b9bff;
  --anatomy-weight:.6px;--anatomy-ease:cubic-bezier(.32,.72,0,1);
  --anatomy-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
  --anatomy-lift:inset 0 1px 0 0 #ffffff0a,inset 0 0 0 1px #ffffff06,0 0 0 1px #00000026,0 1px 1px -.5px #00000014,0 3px 3px -1.5px #00000014,0 6px 6px -3px #00000014,0 12px 12px -6px #00000014;
}
.iso[data-theme="light"]{
  --anatomy-page:#f2f2ef;--anatomy-card:#fbfbfa;--anatomy-text:#57575a;--anatomy-strong:#18181a;--anatomy-muted:#8c8c90;
  --anatomy-paper:#fbfbfa;--anatomy-face:#ffffff;--anatomy-top:#ffffff;
  --anatomy-shade-0:#dcdcd9;--anatomy-shade-1:#e5e5e2;--anatomy-shade-2:#ededea;--anatomy-shade-3:#f4f4f1;
  --anatomy-lit-top:#ffffff;--anatomy-lit-shade:#eeeeeb;
  --anatomy-hi:#26262a;--anatomy-mid:#8a8a8f;--anatomy-lo:#b4b4b8;--anatomy-faint:#d4d4d6;--anatomy-lit:#000000;
  --anatomy-halo:#8a8a80;--anatomy-halo-opacity:.32;--anatomy-dot:#3a3a3e;
  --anatomy-red:#e5484d;--anatomy-green:#30a46c;--anatomy-blue:#3e63dd;
  --anatomy-lift:inset 0 1px 0 0 #ffffff,0 0 0 1px #0000000f,0 1px 1px -.5px #0000000a,0 3px 3px -1.5px #0000000a,0 6px 6px -3px #0000000a,0 12px 12px -6px #0000000a;
}
.iso-svg{display:block;width:100%;height:auto;overflow:visible}
.iso-svg path,.iso-svg circle{vector-effect:non-scaling-stroke}
.iso-fill{fill:var(--anatomy-paper);stroke:none}
.iso-solid[data-lit]>.iso-fill{fill:var(--anatomy-face)}
.iso-shade,.iso-top{stroke:none}
.iso-shade[data-shade="0"]{fill:var(--anatomy-shade-0)}
.iso-shade[data-shade="1"]{fill:var(--anatomy-shade-1)}
.iso-shade[data-shade="2"]{fill:var(--anatomy-shade-2)}
.iso-shade[data-shade="3"]{fill:var(--anatomy-shade-3)}
.iso-top{fill:var(--anatomy-top)}
.iso-solid[data-lit]>.iso-top{fill:var(--anatomy-lit-top)}
.iso-solid[data-lit]>.iso-shade{fill:var(--anatomy-lit-shade)}
.iso-solid[data-seamless]>.iso-shade,.iso-solid[data-seamless]>.iso-top{stroke-width:.4;stroke-linejoin:round}
.iso-solid[data-seamless]>.iso-shade[data-shade="0"]{stroke:var(--anatomy-shade-0)}
.iso-solid[data-seamless]>.iso-shade[data-shade="1"]{stroke:var(--anatomy-shade-1)}
.iso-solid[data-seamless]>.iso-shade[data-shade="2"]{stroke:var(--anatomy-shade-2)}
.iso-solid[data-seamless]>.iso-shade[data-shade="3"]{stroke:var(--anatomy-shade-3)}
.iso-solid[data-seamless]>.iso-top{stroke:var(--anatomy-top)}
.iso-solid[data-seamless][data-lit]>.iso-top{stroke:var(--anatomy-lit-top)}
.iso-solid[data-seamless][data-lit]>.iso-shade{stroke:var(--anatomy-lit-shade)}
.iso-solid[data-lit]>.iso-edge{stroke:var(--anatomy-lit)}
.iso-halo{fill:var(--anatomy-halo);stroke:none;filter:blur(9px);opacity:var(--anatomy-halo-opacity);transform:translateY(3px)}
.iso-line{fill:none;stroke:var(--anatomy-lo);stroke-width:var(--anatomy-weight);stroke-linecap:round;stroke-linejoin:round}
.iso-line[data-tone="hi"]{stroke:var(--anatomy-hi)}
.iso-line[data-tone="mid"]{stroke:var(--anatomy-mid)}
.iso-line[data-tone="lo"]{stroke:var(--anatomy-lo)}
.iso-line[data-tone="faint"]{stroke:var(--anatomy-faint)}
.iso-line[data-tone="lit"]{stroke:var(--anatomy-lit)}
.iso-line[data-tone="red"]{stroke:var(--anatomy-red)}
.iso-line[data-tone="green"]{stroke:var(--anatomy-green)}
.iso-line[data-tone="blue"]{stroke:var(--anatomy-blue)}
.iso-line[data-dotted]{stroke-dasharray:.01 3.5;stroke-width:1}
.iso-line[data-dashed]{stroke-dasharray:3 3}
.iso-line[data-flow]{stroke-dasharray:2 6}
.iso-wire-end{fill:var(--anatomy-paper);stroke:var(--anatomy-lo);stroke-width:var(--anatomy-weight)}
.iso-wire[data-tone="hi"] .iso-wire-end{stroke:var(--anatomy-hi)}
.iso-wire[data-tone="mid"] .iso-wire-end{stroke:var(--anatomy-mid)}
.iso-wire[data-tone="faint"] .iso-wire-end{stroke:var(--anatomy-faint)}
.iso-wire[data-tone="lit"] .iso-wire-end{stroke:var(--anatomy-lit)}
.iso-dots circle{fill:var(--anatomy-dot);stroke:none;opacity:.32}
.iso-dots[data-tone="hi"] circle{opacity:.85}
.iso-dots[data-tone="mid"] circle{opacity:.45}
.iso-dots[data-tone="lo"] circle{opacity:.22}
.iso-dots[data-tone="faint"] circle{opacity:.12}
.iso-face-text{fill:var(--anatomy-mid);font-family:var(--anatomy-mono);letter-spacing:.04em}
.iso-face-text[data-tone="hi"]{fill:var(--anatomy-hi)}
.iso-face-text[data-tone="lo"]{fill:var(--anatomy-lo)}
.iso-face-text[data-tone="faint"]{fill:var(--anatomy-faint)}
.tb-body{fill:var(--anatomy-shade-2);stroke:none}
.tb-shine{fill:var(--anatomy-top);stroke:none}
.tb-shade{fill:var(--anatomy-shade-0);stroke:none}
.tb-ring{fill:none;stroke:var(--anatomy-lo);stroke-width:.45;stroke-linecap:butt;stroke-linejoin:round}
.tb-ring[data-tone="mid"]{stroke:var(--anatomy-mid)}
.tb-ring[data-tone="faint"]{stroke:var(--anatomy-faint)}
.tb-ring[data-tone="hi"]{stroke:var(--anatomy-hi)}
@keyframes iso-flow{to{stroke-dashoffset:-32}}
@keyframes iso-pulse{0%,100%{opacity:.18}12%{opacity:1}40%{opacity:.18}}
.iso-line[data-flow]{animation:iso-flow 1600ms linear infinite}
.iso-dots circle[data-pulse]{animation:iso-pulse 1600ms steps(1,end) infinite;animation-delay:var(--pulse-at,0ms)}
.iso-figure{margin:32px 0 36px}
.iso-plate{position:relative;padding:52px 24px;border-radius:0;background:var(--anatomy-card);box-shadow:0 0 0 1px var(--anatomy-mid);--anatomy-paper:var(--anatomy-card)}
.iso-plate-corners{position:absolute;inset:18px 20px;pointer-events:none}
.iso-plate-corner{position:absolute;color:var(--anatomy-muted);font-family:var(--anatomy-mono);font-size:10.5px;line-height:1;letter-spacing:.04em;white-space:nowrap}
.iso-plate-corner[data-corner="fig"]{top:0;left:0;color:var(--anatomy-text)}
.iso-plate-corner[data-corner="title"]{top:0;right:0;text-transform:uppercase;letter-spacing:.1em}
.iso-plate-corner[data-corner="hint"]{bottom:0;left:0;text-transform:uppercase;letter-spacing:.1em}
.iso-plate-corner[data-corner="readout"]{right:0;bottom:0;color:var(--anatomy-text);font-variant-numeric:tabular-nums}
.iso-plate .iso-svg{margin:0 auto}
.iso-legend{display:grid;gap:8px;margin-top:12px;color:var(--anatomy-muted);font-size:13px;line-height:1.55}
.iso-keys{display:flex;flex-wrap:wrap;gap:6px 18px}
.iso-key{display:inline-flex;align-items:center;gap:7px}
.iso-swatch{width:16px;height:10px;flex:none;overflow:visible}
.iso-swatch path{fill:none;stroke:var(--anatomy-hi);stroke-width:1;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.iso-swatch[data-mark="raised"] path,.iso-swatch[data-mark="flat"] path{stroke:var(--anatomy-mid)}
.iso-swatch[data-mark="lit"] path{stroke:var(--anatomy-lit)}
.iso-swatch[data-mark="dim"] path{stroke:var(--anatomy-lo)}
.iso-swatch[data-mark="dotted"] path{stroke-dasharray:.01 3;stroke-width:1.4}
.iso-swatch[data-mark="dashed"] path{stroke-dasharray:3 2.5}
.iso-swatch[data-mark="red"] path{stroke:var(--anatomy-red)}
.iso-swatch[data-mark="green"] path{stroke:var(--anatomy-green)}
.iso-swatch[data-mark="blue"] path{stroke:var(--anatomy-blue)}
.iso-swatch-crease{stroke:var(--anatomy-lo)!important}
@media (max-width:560px){.iso-plate{padding:48px 12px 70px}.iso-plate-corner[data-corner="hint"]{bottom:18px}}
@media (prefers-reduced-motion:reduce){.iso-line[data-flow],.iso-dots circle[data-pulse]{animation:none}}
`;

return { AZIMUTH, ELEVATION, SHADES, cameraOf, iso, towardViewer, depthOf, pathOf, joinPaths, roundedPlan, extrude, ringOf, slabOf, circleRing, cylinder, insetPlan, onTop, planOutline, lineOnTop, segment, rise, ring, pointsAt, dotGrid, corners, boxCorners, knurl, sideArc, ringSeam, sideSeam, sideRing, coil, topTicks, sideTicks, radialTicks, haloOf, axisVector, translateAlong, holdStill, topMatrix, sideMatrix, screenRise, fitProjection, solidSvg, lineSvg, dotsSvg, fadedSvg, fadeLineSvg, wireSvg, faceTextSvg, groupSvg, figureSvg, plateHtml, pageHtml, ISO_CSS };
})();
var G = (function (cameraOf, iso, pathOf) {


const TAU = Math.PI * 2;
const LIGHT_UP = 1.2;
const BANDS = [0, 0.2, 0.42, 0.62];

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const unit3 = (a) => {
  const length = len3(a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function viewOf(P) {
  const { sinA, cosA, sinE, cosE } = cameraOf(P);
  return [cosA * cosE, sinA * cosE, sinE];
}

function lightOf(P) {
  const { sinA, cosA } = cameraOf(P);
  return unit3([-sinA, cosA, LIGHT_UP]);
}

const scaleOf = (P) => cameraOf(P).k;

function bandOf(score) {
  let tone = 0;
  while (tone < BANDS.length && score >= BANDS[tone]) tone++;
  return tone;
}

const toneOf = (normal, P) => bandOf(dot3(unit3(normal), lightOf(P)));

function frameAlong(o, a) {
  const axis = unit3(a);
  const helper = Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const u = unit3(cross3(helper, axis));
  const v = cross3(axis, u);
  return { o, a: axis, u, v };
}

const frameOf = (o, a, u, v) => ({ o, a, u, v });

function pointOf(F, s, r, angle) {
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  return [
    F.o[0] + F.a[0] * s + r * (c * F.u[0] + n * F.v[0]),
    F.o[1] + F.a[1] * s + r * (c * F.u[1] + n * F.v[1]),
    F.o[2] + F.a[2] * s + r * (c * F.u[2] + n * F.v[2]),
  ];
}

const radialOf = (F, angle) => {
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  return [c * F.u[0] + n * F.v[0], c * F.u[1] + n * F.v[1], c * F.u[2] + n * F.v[2]];
};

const tangentOf = (F, angle) => {
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  return [-n * F.u[0] + c * F.v[0], -n * F.u[1] + c * F.v[1], -n * F.u[2] + c * F.v[2]];
};

const angleToward = (F, direction) => Math.atan2(dot3(direction, F.v), dot3(direction, F.u));

function hullTagged(points) {
  const sorted = [...points].sort((a, b) => a.p[0] - b.p[0] || a.p[1] - b.p[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o, a, b) => (a.p[0] - o.p[0]) * (b.p[1] - o.p[1]) - (a.p[1] - o.p[1]) * (b.p[0] - o.p[0]);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 1e-9) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (let index = sorted.length - 1; index >= 0; index--) {
    const point = sorted[index];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 1e-9) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const hullOf = (points) => hullTagged(points.map((p) => ({ p }))).map(({ p }) => p);

function runsOf(flags) {
  const count = flags.length;
  const start = flags.findIndex((flag, index) => flag !== flags[(index + count - 1) % count]);
  if (start < 0) return flags[0] ? [Array.from({ length: count + 1 }, (_, index) => index % count)] : [];
  const runs = [];
  let run = null;
  for (let step = 0; step < count; step++) {
    const index = (start + step) % count;
    if (flags[index]) {
      if (!run) run = [index];
      run.push((index + 1) % count);
    } else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);
  return runs;
}

function groupsOf(keys) {
  const count = keys.length;
  const out = [];
  const start = keys.findIndex((key, index) => key !== keys[(index + count - 1) % count]);
  if (start < 0) {
    if (keys[0] !== null) out.push({ key: keys[0], run: Array.from({ length: count + 1 }, (_, index) => index % count) });
    return out;
  }
  let current = null;
  for (let step = 0; step < count; step++) {
    const index = (start + step) % count;
    const key = keys[index];
    if (current && current.key === key) {
      current.run.push((index + 1) % count);
      continue;
    }
    if (current && current.key !== null) out.push(current);
    current = { key, run: [index, (index + 1) % count] };
  }
  if (current && current.key !== null) out.push(current);
  return out;
}

const stepsFor = (radius, least = 16, most = 112, scale = 0) => Math.max(least, Math.min(most, scale ? Math.ceil((TAU * radius * scale) / 3) : Math.round((radius * 1.3) / 4) * 4));

function chains(edges) {
  const out = [];
  let current = null;
  for (const [a, b, keep] of edges) {
    if (!keep) {
      if (current) out.push(current);
      current = null;
      continue;
    }
    if (!current) current = [a];
    current.push(b);
  }
  if (current) out.push(current);
  if (out.length > 1 && edges[0][2] && edges[edges.length - 1][2]) {
    const last = out.pop();
    out[0] = [...last, ...out[0].slice(1)];
  }
  return out;
}

function labelledArcs(nr, na, view, light, gr = nr, ga = na) {
  const cuts = [];
  if (Math.abs(gr) > 1e-9) {
    const visibleCut = -(ga * view.a) / (gr * view.flat);
    if (visibleCut > -1 && visibleCut < 1) {
      const d = Math.acos(visibleCut);
      cuts.push(view.phi - d, view.phi + d);
    }
  }
  if (Math.abs(nr) > 1e-9) {
    for (const threshold of BANDS) {
      const c = (threshold - na * light.a) / (nr * light.flat);
      if (c > -1 && c < 1) {
        const d = Math.acos(c);
        cuts.push(light.phi - d, light.phi + d);
      }
    }
  }
  const wrap = (angle) => ((angle % TAU) + TAU) % TAU;
  const sorted = [...new Set(cuts.map((angle) => Math.round(wrap(angle) * 1e9) / 1e9))].sort((a, b) => a - b);
  const label = (angle) => {
    const facing = gr * view.flat * Math.cos(angle - view.phi) + ga * view.a;
    if (facing <= 1e-9) return -1;
    return bandOf(nr * light.flat * Math.cos(angle - light.phi) + na * light.a);
  };
  if (!sorted.length) {
    const tone = label(0);
    return tone < 0 ? [] : [{ tone, from: 0, to: TAU, full: true }];
  }
  const arcs = sorted.map((from, index) => {
    const to = index + 1 < sorted.length ? sorted[index + 1] : sorted[0] + TAU;
    return { tone: label((from + to) / 2), from, to };
  });
  const merged = [];
  for (const arc of arcs) {
    const last = merged[merged.length - 1];
    if (last && last.tone === arc.tone && Math.abs(last.to - arc.from) < 1e-9) last.to = arc.to;
    else merged.push({ ...arc });
  }
  if (merged.length > 1 && merged[0].tone === merged[merged.length - 1].tone && Math.abs(merged[merged.length - 1].to - TAU - merged[0].from) < 1e-9) {
    const last = merged.pop();
    merged[0].from = last.from - TAU;
  }
  return merged.filter((arc) => arc.tone >= 0);
}

function hermiteSlopes(run) {
  const n = run.length - 1;
  const h = Array.from({ length: n }, (_, j) => run[j + 1][0] - run[j][0]);
  const delta = h.map((value, j) => (run[j + 1][1] - run[j][1]) / value);
  const d = new Array(n + 1).fill(0);
  const end = (h0, h1, d0, d1) => {
    let value = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (Math.sign(value) !== Math.sign(d0)) value = 0;
    else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(value) > Math.abs(3 * d0)) value = 3 * d0;
    return value;
  };
  if (n === 1) d[0] = d[1] = delta[0];
  else {
    d[0] = end(h[0], h[1], delta[0], delta[1]);
    d[n] = end(h[n - 1], h[n - 2], delta[n - 1], delta[n - 2]);
  }
  for (let k = 1; k < n; k++) {
    if (delta[k - 1] * delta[k] <= 0) continue;
    const w1 = 2 * h[k] + h[k - 1];
    const w2 = h[k] + 2 * h[k - 1];
    d[k] = (w1 + w2) / (w1 / delta[k - 1] + w2 / delta[k]);
  }
  return d;
}

function curveRuns(meridian) {
  const m = meridian.length;
  const segments = new Array(m - 1).fill(null);
  let start = 0;
  while (start < m - 1) {
    let end = start + 1;
    while (end < m - 1 && meridian[end][2] && Math.abs(meridian[end + 1][0] - meridian[end][0]) > 1e-9 && Math.abs(meridian[end][0] - meridian[end - 1][0]) > 1e-9) end++;
    const run = meridian.slice(start, end + 1);
    const n = run.length - 1;
    if (n >= 2 && run.every((point, j) => j === 0 || Math.abs(point[0] - run[j - 1][0]) > 1e-9)) {
      const d = hermiteSlopes(run);
      for (let j = 0; j < n; j++) {
        const [s0, r0] = run[j];
        const [s1, r1] = run[j + 1];
        const hj = s1 - s0;
        const d0 = d[j];
        const d1 = d[j + 1];
        const radius = (s) => {
          const t = (s - s0) / hj;
          return (2 * t ** 3 - 3 * t ** 2 + 1) * r0 + (t ** 3 - 2 * t ** 2 + t) * hj * d0 + (-2 * t ** 3 + 3 * t ** 2) * r1 + (t ** 3 - t ** 2) * hj * d1;
        };
        const slope = (s) => {
          const t = (s - s0) / hj;
          return ((6 * t ** 2 - 6 * t) * r0 + (6 * t - 6 * t ** 2) * r1) / hj + (3 * t ** 2 - 4 * t + 1) * d0 + (3 * t ** 2 - 2 * t) * d1;
        };
        segments[start + j] = { radius, slope };
      }
    }
    start = end;
  }
  return segments;
}

function curved(meridian, P, segments, { error = 0.2, depth = 6 } = {}) {
  const k = scaleOf(P);
  const out = [meridian[0]];
  for (let i = 0; i < meridian.length - 1; i++) {
    const curve = segments[i];
    const [s0] = meridian[i];
    const [s1] = meridian[i + 1];
    if (curve) {
      const split = (a, b, level) => {
        const mid = (a + b) / 2;
        const chord = (curve.radius(a) + curve.radius(b)) / 2;
        if (level < depth && Math.abs(curve.radius(mid) - chord) * k > error) {
          split(a, mid, level + 1);
          out.push([mid, curve.radius(mid), 1]);
          split(mid, b, level + 1);
        }
      };
      split(s0, s1, 0);
    }
    out.push(meridian[i + 1]);
  }
  return out;
}

function smoothRows(meridian, F, P, { rows = 6, slope = null, radius = null, steps = 48, error = 0.35, depth: deepest = 8, fineness = 0.1 } = {}) {
  const V = viewOf(P);
  const L = lightOf(P);
  const view = { a: dot3(F.a, V), flat: Math.hypot(dot3(F.u, V), dot3(F.v, V)), phi: Math.atan2(dot3(F.v, V), dot3(F.u, V)) };
  const light = { a: dot3(F.a, L), flat: Math.hypot(dot3(F.u, L), dot3(F.v, L)), phi: Math.atan2(dot3(F.v, L), dot3(F.u, L)) };
  const m = meridian.length;
  const faces = [];
  for (let i = 0; i < m - 1; i++) {
    const ds = meridian[i + 1][0] - meridian[i][0];
    const dr = meridian[i + 1][1] - meridian[i][1];
    const length = Math.hypot(ds, dr) || 1;
    faces.push([ds / length, -dr / length]);
  }
  const splines = slope ? null : curveRuns(meridian);
  const vertexNormal = (k, own) => {
    if (k <= 0 || k >= m - 1 || !meridian[k][2]) return own;
    const a = faces[k - 1];
    const b = faces[k];
    const x = a[0] + b[0];
    const y = a[1] + b[1];
    const length = Math.hypot(x, y) || 1;
    return [x / length, y / length];
  };
  const normalAt = (i, u) => {
    const [s0] = meridian[i];
    const [s1] = meridian[i + 1];
    const s = s0 + (s1 - s0) * u;
    const sign = Math.sign(s1 - s0) || 1;
    const g = slope ? slope(s) : splines[i] ? splines[i].slope(s) : null;
    if (g !== null) {
      const length = Math.hypot(1, g);
      return [sign / length, (-sign * g) / length];
    }
    const a = vertexNormal(i, faces[i]);
    const b = vertexNormal(i + 1, faces[i]);
    const x = a[0] + (b[0] - a[0]) * u;
    const y = a[1] + (b[1] - a[1]) * u;
    const length = Math.hypot(x, y) || 1;
    return [x / length, y / length];
  };
  const pointAt = (i, u, angle) => {
    const [s0, r0] = meridian[i];
    const [s1, r1] = meridian[i + 1];
    const s = s0 + (s1 - s0) * u;
    return iso(pointOf(F, s, radius ? radius(s) : splines && splines[i] ? splines[i].radius(s) : r0 + (r1 - r0) * u, angle), P);
  };
  const buckets = [[], [], [], [], []];
  const fine = TAU / Math.max(24, Math.min(192, steps * 1.5));
  const arcPoints = (i, u, from, to) => {
    const count = Math.max(1, Math.ceil((to - from) / fine));
    return Array.from({ length: count + 1 }, (_, index) => pointAt(i, u, from + ((to - from) * index) / count));
  };
  const centreOf = (arc, reference) => {
    let mid = (arc.from + arc.to) / 2 - reference;
    mid = ((mid % TAU) + TAU) % TAU;
    return mid;
  };
  const levelOf = (i, u) => {
    const [nr, na] = normalAt(i, u);
    const groups = new Map();
    for (const arc of labelledArcs(nr, na, view, light, faces[i][0], faces[i][1])) {
      if (!groups.has(arc.tone)) groups.set(arc.tone, []);
      groups.get(arc.tone).push(arc);
    }
    for (const list of groups.values()) list.sort((x, y) => centreOf(x, light.phi) - centreOf(y, light.phi));
    return { i, u, groups };
  };
  const same = (x, y) => {
    if (x.groups.size !== y.groups.size) return false;
    for (const [tone, list] of x.groups) if ((y.groups.get(tone) ?? []).length !== list.length) return false;
    return true;
  };
  const align = (reference, arc) => {
    const out = { ...arc };
    const centre = (reference.from + reference.to) / 2;
    while ((out.from + out.to) / 2 - centre > Math.PI) {
      out.from -= TAU;
      out.to -= TAU;
    }
    while (centre - (out.from + out.to) / 2 > Math.PI) {
      out.from += TAU;
      out.to += TAU;
    }
    return out;
  };
  const strayOf = (i, a, mid, b) => {
    let worst = 0;
    for (const [tone, list] of mid.groups) {
      list.forEach((arc, index) => {
        const lo = align(arc, a.groups.get(tone)[index]);
        const hi = align(arc, b.groups.get(tone)[index]);
        for (const key of ["from", "to"]) {
          const p = pointAt(i, mid.u, arc[key]);
          const p0 = pointAt(i, a.u, lo[key]);
          const p1 = pointAt(i, b.u, hi[key]);
          worst = Math.max(worst, Math.hypot(p[0] - (p0[0] + p1[0]) / 2, p[1] - (p0[1] + p1[1]) / 2));
        }
      });
    }
    return worst;
  };
  const sheet = (tone, levels) => {
    levels[0].groups.get(tone).forEach((arc, index) => {
      const chain = [arc];
      for (let k = 1; k < levels.length; k++) chain.push(align(chain[k - 1], levels[k].groups.get(tone)[index]));
      const last = levels.length - 1;
      const points = [...arcPoints(levels[0].i, levels[0].u, chain[0].from, chain[0].to)];
      for (let k = 1; k < last; k++) points.push(pointAt(levels[k].i, levels[k].u, chain[k].to));
      points.push(...arcPoints(levels[last].i, levels[last].u, chain[last].from, chain[last].to).reverse());
      for (let k = last - 1; k >= 1; k--) points.push(pointAt(levels[k].i, levels[k].u, chain[k].from));
      buckets[tone].push(pathOf(oriented(points), true));
    });
  };
  const overlap = (x, y) => Math.min(x.to, y.to) - Math.max(x.from, y.from);
  const strip = (tone, a, b) => {
    const below = a.groups.get(tone) ?? [];
    const above = (b.groups.get(tone) ?? []).map((arc) => ({ arc, used: false }));
    const quad = (lo, hi) => {
      const points = [...arcPoints(a.i, a.u, lo.from, lo.to), ...arcPoints(b.i, b.u, hi.from, hi.to).reverse()];
      buckets[tone].push(pathOf(oriented(points), true));
    };
    for (const arc of below) {
      let best = null;
      let score = -Infinity;
      for (const entry of above) {
        if (entry.used) continue;
        const aligned = align(arc, entry.arc);
        const value = overlap(arc, aligned);
        if (value > score) (score = value), (best = entry);
      }
      if (best && score > -0.05) {
        best.used = true;
        quad(arc, align(arc, best.arc));
      } else {
        const centre = (arc.from + arc.to) / 2;
        quad(arc, { from: centre, to: centre });
      }
    }
    for (const entry of above) {
      if (entry.used) continue;
      const centre = (entry.arc.from + entry.arc.to) / 2;
      quad({ from: centre, to: centre }, entry.arc);
    }
  };
  const k = scaleOf(P);
  let run = [];
  const flush = () => {
    const tones = [...new Set(run.flatMap((level) => [...level.groups.keys()]))].sort((x, y) => x - y);
    for (const tone of tones) {
      const countOf = (level) => (level.groups.get(tone) ?? []).length;
      let start = 0;
      for (let at = 1; at <= run.length; at++) {
        if (at < run.length && countOf(run[at - 1]) === countOf(run[at])) continue;
        if (at - 1 > start && countOf(run[start])) sheet(tone, run.slice(start, at));
        if (at < run.length) strip(tone, run[at - 1], run[at]);
        start = at;
      }
    }
    run = [];
  };
  for (let i = 0; i < m - 1; i++) {
    const ds = meridian[i + 1][0] - meridian[i][0];
    if (Math.abs(ds) < 1e-9) {
      flush();
      continue;
    }
    const count = Math.max(1, rows);
    const reach = (Math.hypot(ds, meridian[i + 1][1] - meridian[i][1]) * k) / count;
    const limit = Math.max(1, Math.min(deepest, Math.ceil(Math.log2(Math.max(2, reach / fineness)))));
    const coarse = Array.from({ length: count + 1 }, (_, index) => levelOf(i, index / count));
    run.push(coarse[0]);
    const refine = (a, b, depth) => {
      const mid = levelOf(i, (a.u + b.u) / 2);
      const split = depth < limit && (!same(a, b) || !same(a, mid) || (depth < 6 && strayOf(i, a, mid, b) > error));
      if (!split) {
        run.push(b);
        return;
      }
      refine(a, mid, depth + 1);
      refine(mid, b, depth + 1);
    };
    for (let index = 1; index <= count; index++) refine(coarse[index - 1], coarse[index], 0);
  }
  flush();
  return buckets;
}

function sideOf(meridian) {
  const m = meridian.length;
  let first = 0;
  let last = m - 1;
  if (meridian[0][1] <= 1e-9) first = 1;
  if (meridian[m - 1][1] <= 1e-9) last = m - 2;
  const side = meridian.slice(first, last + 1);
  for (let index = 1; index < side.length; index++) if (side[index][0] - side[index - 1][0] <= 1e-9) return null;
  return side.length >= 3 ? side : null;
}

function surfaceOf(side, F, P, rims, { samples = 96, slope = null } = {}) {
  const V = viewOf(P);
  const aV = dot3(F.a, V);
  const facing = Math.atan2(dot3(F.v, V), dot3(F.u, V));
  const [left, right] = silhouettePoints(side, F, P, { samples, slope });
  if (left.length <= samples || right.length <= samples) return null;
  const s0 = side[0][0];
  const s1 = side[side.length - 1][0];
  const angleOf = (point) => angleToward(F, sub3(point, add3(F.o, mul3(F.a, dot3(sub3(point, F.o), F.a)))));
  const wrap = (angle) => ((angle % TAU) + TAU) % TAU;
  const arc = (s, r, from, to, through) => {
    let sweep = wrap(to - from);
    if (wrap(through - from) > sweep) sweep -= TAU;
    const count = Math.max(4, Math.ceil(Math.abs(sweep) / (TAU / 96)), Math.ceil((Math.abs(sweep) * r * scaleOf(P)) / 1.5));
    return Array.from({ length: count + 1 }, (_, index) => iso(pointOf(F, s, r, from + (sweep * index) / count), P));
  };
  const r0 = side[0][1];
  const r1 = side[side.length - 1][1];
  const bottom = -aV > 0 ? facing + Math.PI : facing;
  const top = aV > 0 ? facing + Math.PI : facing;
  const L = left.map((point) => iso(point, P));
  const R = right.map((point) => iso(point, P));
  const topArc = arc(s1, r1, angleOf(left[left.length - 1]), angleOf(right[right.length - 1]), top);
  const bottomArc = arc(s0, r0, angleOf(right[0]), angleOf(left[0]), bottom);
  const keepFirst = rims === "all" || rims === "first" || rims === "ends";
  const keepLast = rims === "all" || rims === "last" || rims === "ends";
  const fill = pathOf([...L, ...topArc, ...[...R].reverse(), ...bottomArc], true);
  const outline = [pathOf(L), pathOf(R), keepLast ? pathOf(topArc) : "", keepFirst ? pathOf(bottomArc) : ""].join("");
  const hull = hullOf([...arc(s0, r0, 0, TAU - 1e-6, Math.PI), ...arc(s1, r1, 0, TAU - 1e-6, Math.PI), ...L, ...R]);
  let gap = 0;
  for (const p of [...L, ...R]) {
    let best = Infinity;
    for (let index = 0; index < hull.length; index++) {
      const a = hull[index];
      const b = hull[(index + 1) % hull.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
    }
    gap = Math.max(gap, best);
  }
  return { fill, outline, gap };
}

const softOf = (meridian) => meridian.some((point) => Boolean(point[2]));

function lathe(meridian, F, P, { steps = stepsFor(Math.max(...meridian.map(([, r]) => r)), 32, 160, scaleOf(P)), fill = "auto", hole = null, bevel = 0, rims = "all", smooth: asked = "auto", waist = 0.5 } = {}) {
  const smooth = asked === "auto" ? softOf(meridian) : asked;
  const V = viewOf(P);
  const L = lightOf(P);
  const aV = dot3(F.a, V);
  const uV = dot3(F.u, V);
  const vV = dot3(F.v, V);
  const aL = dot3(F.a, L);
  const uL = dot3(F.u, L);
  const vL = dot3(F.v, L);
  const n = steps;
  const m = meridian.length;
  const rings = meridian.map(([s, r]) => Array.from({ length: n }, (_, j) => iso(pointOf(F, s, r, (j / n) * TAU), P)));
  const midC = [];
  const midS = [];
  for (let j = 0; j < n; j++) {
    const t = ((j + 0.5) / n) * TAU;
    midC.push(Math.cos(t));
    midS.push(Math.sin(t));
  }
  const seen = [];
  const tones = [];
  for (let i = 0; i < m - 1; i++) {
    const ds = meridian[i + 1][0] - meridian[i][0];
    const dr = meridian[i + 1][1] - meridian[i][1];
    const length = Math.hypot(ds, dr);
    const row = [];
    const toneRow = [];
    for (let j = 0; j < n; j++) {
      if (length < 1e-9) {
        row.push(false);
        toneRow.push(0);
        continue;
      }
      const facing = ds * (midC[j] * uV + midS[j] * vV) - dr * aV;
      const lit = (ds * (midC[j] * uL + midS[j] * vL) - dr * aL) / length;
      row.push(facing > 1e-6 * length);
      toneRow.push(bandOf(lit));
    }
    seen.push(row);
    tones.push(toneRow);
  }
  const buckets = [[], [], [], [], []];
  const all = [];
  const smoothed = smooth ? smoothRows(meridian, F, P, { steps, ...(smooth === true ? {} : smooth) }) : null;
  if (smoothed) smoothed.forEach((list, tone) => list.forEach((d) => (buckets[tone].push(d), all.push(d))));
  for (let i = 0; i < m - 1; i++) {
    if (smoothed && Math.abs(meridian[i + 1][0] - meridian[i][0]) > 1e-9) continue;
    const keys = seen[i].map((visible, j) => (visible ? tones[i][j] : null));
    for (const { key, run } of groupsOf(keys)) {
      const a = run.map((j) => rings[i][j]);
      const b = run.map((j) => rings[i + 1][j]).reverse();
      const d = pathOf(oriented([...a, ...b]), true);
      buckets[key].push(d);
      all.push(d);
    }
  }
  const phi = Math.atan2(vV, uV);
  const flatV = Math.hypot(uV, vV);
  const rangeOf = (i) => {
    const ds = meridian[i + 1][0] - meridian[i][0];
    const dr = meridian[i + 1][1] - meridian[i][1];
    if (Math.hypot(ds, dr) < 1e-9) return null;
    if (Math.abs(ds) < 1e-9 || flatV < 1e-9) return -dr * aV > 1e-9 ? [-1, 1] : null;
    const c = (dr * aV) / (ds * flatV);
    return ds > 0 ? [Math.max(-1, c), 1] : [-1, Math.min(1, c)];
  };
  const arcsOf = (ranges) => {
    if (ranges.some((range) => !range)) return [];
    const lo = Math.max(...ranges.map(([x]) => x));
    const hi = Math.min(...ranges.map(([, x]) => x));
    if (lo >= hi - 1e-9) return [];
    const near = Math.acos(Math.min(1, hi));
    const far = Math.acos(Math.max(-1, lo));
    if (hi >= 1 && lo <= -1) return [[phi, phi + TAU]];
    if (hi >= 1) return [[phi - far, phi + far]];
    if (lo <= -1) return [[phi + near, phi + TAU - near]];
    return [[phi + near, phi + far], [phi - far, phi - near]];
  };
  const along = (s, r, [from, to]) => {
    const count = Math.max(2, Math.ceil(((to - from) * Math.max(r, 1e-6) * scaleOf(P)) / 1.5));
    return Array.from({ length: count + 1 }, (_, j) => iso(pointOf(F, s, r, from + ((to - from) * j) / count), P));
  };
  const creases = [];
  for (let i = 1; i < m - 1; i++) {
    if (meridian[i][2] || meridian[i][1] <= 1e-9) continue;
    for (const arc of arcsOf([rangeOf(i - 1), rangeOf(i)])) creases.push(pathOf(along(meridian[i][0], meridian[i][1], arc)));
  }
  let bevelPath = "";
  if (bevel > 0 && m > 2) {
    const ends = [];
    if (meridian[0][1] <= 1e-9) ends.push([0, 1, 1]);
    if (meridian[m - 1][1] <= 1e-9) ends.push([m - 2, m - 2, m - 3]);
    for (const [cap, rim, side] of ends) {
      const [s, r] = meridian[rim];
      for (const arc of arcsOf([rangeOf(cap), rangeOf(side)])) {
        const inset = along(s, Math.max(0, r - bevel), arc);
        const edge = along(s, r, arc);
        bevelPath += pathOf([edge[0], ...inset.slice(1, -1), edge[edge.length - 1]]);
      }
    }
  }
  const { fill: fillPath, outline } = outlineOf(meridian, F, P, { steps: n, fill, hole, rims, smooth, waist, all });
  return {
    fill: fillPath,
    outline,
    crease: creases.join(""),
    top: buckets[4].join(""),
    shades: buckets.slice(0, 4).map((list) => list.join("")),
    bevel: bevelPath || undefined,
    seamless: Boolean(smoothed),
  };
}

function shapeOf(meridian, P, smooth) {
  if (smooth && smooth.radius) {
    const segments = meridian.slice(0, -1).map(([s0], index) => (Math.abs(meridian[index + 1][0] - s0) > 1e-9 ? { radius: smooth.radius, slope: smooth.slope } : null));
    return curved(meridian, P, segments);
  }
  const curves = smooth && !smooth.slope ? curveRuns(meridian) : null;
  return curves && curves.some(Boolean) ? curved(meridian, P, curves) : meridian;
}

function outlineOf(meridian, F, P, { steps = stepsFor(Math.max(...meridian.map(([, r]) => r)), 32, 160, scaleOf(P)), fill = "auto", hole = null, rims = "all", smooth: asked = "auto", waist = 0.5, all = null } = {}) {
  const smooth = asked === "auto" ? softOf(meridian) : asked;
  const n = steps;
  let fillPath;
  let outline;
  const shape = shapeOf(meridian, P, smooth);
  const side = fill === "auto" || fill === "surface" ? sideOf(shape) : null;
  const surface = side && !hole ? surfaceOf(side, F, P, rims, { slope: smooth && smooth.slope ? smooth.slope : null }) : null;
  if (surface && (fill === "surface" || surface.gap > waist)) {
    fillPath = surface.fill;
    outline = surface.outline;
  } else if (fill === "hull" || fill === "auto" || fill === "surface") {
    const most = Math.max(...shape.map(([, r]) => r));
    const around = Math.min(320, Math.max(n, Math.ceil((TAU * most * scaleOf(P)) / 1.5)));
    const tagged = [];
    shape.forEach(([s, r], index) => {
      for (let j = 0; j < around; j++) tagged.push({ p: iso(pointOf(F, s, r, (j / around) * TAU), P), ring: index });
    });
    const hull = hullTagged(tagged);
    const holePath = hole ? pathOf(Array.from({ length: around }, (_, j) => iso(pointOf(F, hole[0], hole[1], (j / around) * TAU), P)), true) : "";
    fillPath = pathOf(hull.map(({ p }) => p), true) + holePath;
    if (rims === "all") {
      outline = pathOf(hull.map(({ p }) => p), true) + holePath;
    } else {
      const keepFirst = rims === "first" || rims === "ends";
      const keepLast = rims === "last" || rims === "ends";
      const edges = hull.map((a, index) => {
        const b = hull[(index + 1) % hull.length];
        const same = a.ring === b.ring;
        const keep = !same || (a.ring !== 0 && a.ring !== shape.length - 1) || (keepFirst && a.ring === 0) || (keepLast && a.ring === shape.length - 1);
        return [a.p, b.p, keep];
      });
      outline = chains(edges).map((points) => pathOf(points)).join("") + holePath;
    }
  } else {
    fillPath = all ? all.join("") : (({ shades, top }) => [...shades, top].join(""))(lathe(meridian, F, P, { steps: n, fill: "auto", hole, rims, smooth, waist }));
    outline = "";
  }
  return { fill: fillPath, outline };
}

const signedArea = (points) => points.reduce((sum, [x, y], index) => {
  const [nx, ny] = points[(index + 1) % points.length];
  return sum + x * ny - nx * y;
}, 0);

const oriented = (points) => (signedArea(points) < 0 ? [...points].reverse() : points);

const saddleStart = (R, a, angle) => Math.sqrt(Math.max(0, R * R - a * a * Math.cos(angle) ** 2));

function saddleOf(F, a, start, s1, P, { steps = stepsFor(a, 24) } = {}) {
  const V = viewOf(P);
  const L = lightOf(P);
  const n = steps;
  const angle = (j) => (j / n) * TAU;
  const from = typeof start === "function" ? start : (t) => saddleStart(start, a, t);
  const low = Array.from({ length: n }, (_, j) => iso(pointOf(F, from(angle(j)), a, angle(j)), P));
  const high = Array.from({ length: n }, (_, j) => iso(pointOf(F, s1, a, angle(j)), P));
  const seen = [];
  const tones = [];
  for (let j = 0; j < n; j++) {
    const normal = radialOf(F, angle(j + 0.5));
    seen.push(dot3(normal, V) > 1e-6);
    tones.push(bandOf(dot3(normal, L)));
  }
  const buckets = [[], [], [], [], []];
  const fills = [];
  const keys = seen.map((visible, j) => (visible ? tones[j] : null));
  for (const { key, run } of groupsOf(keys)) {
    const d = pathOf(oriented([...run.map((j) => low[j]), ...run.map((j) => high[j]).reverse()]), true);
    buckets[key].push(d);
    fills.push(d);
  }
  const capSeen = dot3(F.a, V) > 1e-6;
  if (capSeen) {
    const d = pathOf(oriented(high), true);
    buckets[bandOf(dot3(F.a, L))].push(d);
    fills.push(d);
  }
  const front = runsOf(seen);
  const back = runsOf(seen.map((visible) => !visible));
  const edges = [];
  for (const run of front) {
    edges.push(pathOf(run.map((j) => low[j])));
    edges.push(pathOf([low[run[0]], high[run[0]]]), pathOf([low[run[run.length - 1]], high[run[run.length - 1]]]));
  }
  for (const run of capSeen ? back : front) edges.push(pathOf(run.map((j) => high[j])));
  return {
    fill: fills.join(""),
    outline: edges.join(""),
    crease: capSeen ? front.map((run) => pathOf(run.map((j) => high[j]))).join("") : "",
    top: buckets[4].join(""),
    shades: buckets.slice(0, 4).map((list) => list.join("")),
    seamless: true,
  };
}

function prismOf(F, polygon, s0, s1, P) {
  const V = viewOf(P);
  const L = lightOf(P);
  const ring = oriented(polygon.map(([x, y]) => [x, y]));
  const n = ring.length;
  const at = (s, [x, y]) => [F.o[0] + F.a[0] * s + F.u[0] * x + F.v[0] * y, F.o[1] + F.a[1] * s + F.u[1] * x + F.v[1] * y, F.o[2] + F.a[2] * s + F.u[2] * x + F.v[2] * y];
  const low = ring.map((point) => iso(at(s0, point), P));
  const high = ring.map((point) => iso(at(s1, point), P));
  const buckets = [[], [], [], [], []];
  const seen = [];
  for (let j = 0; j < n; j++) {
    const [x0, y0] = ring[j];
    const [x1, y1] = ring[(j + 1) % n];
    const normal = unit3(add3(mul3(F.u, y1 - y0), mul3(F.v, -(x1 - x0))));
    const visible = dot3(normal, V) > 1e-6;
    seen.push(visible);
    if (visible) buckets[bandOf(dot3(normal, L))].push(pathOf([low[j], low[(j + 1) % n], high[(j + 1) % n], high[j]], true));
  }
  const ends = [[s0, low, mul3(F.a, -1)], [s1, high, F.a]];
  const capSeen = ends.map(([, , normal]) => dot3(normal, V) > 1e-6);
  ends.forEach(([, points, normal], index) => capSeen[index] && buckets[bandOf(dot3(normal, L))].push(pathOf(points, true)));
  const hull = hullOf([...low, ...high]);
  const creases = [];
  for (let j = 0; j < n; j++) {
    const prev = (j - 1 + n) % n;
    const a = [ring[j][0] - ring[prev][0], ring[j][1] - ring[prev][1]];
    const b = [ring[(j + 1) % n][0] - ring[j][0], ring[(j + 1) % n][1] - ring[j][1]];
    const sharp = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]) || 1) < Math.cos(0.35);
    if (sharp && seen[j] && seen[prev]) creases.push(pathOf([low[j], high[j]]));
    ends.forEach(([, points], index) => capSeen[index] && seen[j] && creases.push(pathOf([points[j], points[(j + 1) % n]])));
  }
  return { fill: pathOf(hull, true), outline: pathOf(hull, true), crease: creases.join(""), top: buckets[4].join(""), shades: buckets.slice(0, 4).map((list) => list.join("")) };
}

function stadium(r0, r1, offset, steps = 32) {
  const circle = (cx, r) => Array.from({ length: steps }, (_, index) => [cx + r * Math.cos((index / steps) * TAU), r * Math.sin((index / steps) * TAU)]);
  return hullOf([...circle(0, r0), ...circle(offset, r1)]);
}

function sphereOf(centre, r, P, { steps = 48 } = {}) {
  const V = viewOf(P);
  const L = lightOf(P);
  const F = frameAlong(centre, V);
  const flat = (p) => iso(p, P);
  const rim = Array.from({ length: steps }, (_, index) => pointOf(F, 0, r, (index / steps) * TAU));
  const outline = pathOf(rim.map(flat), true);
  const capOf = (threshold) => {
    const points = rim.filter((p) => dot3(sub3(p, centre), L) / r >= threshold).map(flat);
    const c = dot3(L, V);
    const LF = frameAlong(add3(centre, mul3(L, r * threshold)), L);
    const radius = r * Math.sqrt(Math.max(0, 1 - threshold * threshold));
    for (let index = 0; index < steps; index++) {
      const p = pointOf(LF, 0, radius, (index / steps) * TAU);
      if (dot3(sub3(p, centre), V) >= -1e-9) points.push(flat(p));
    }
    if (c > threshold) points.push(flat(add3(centre, mul3(V, r))));
    return points.length > 2 ? pathOf(hullOf(points), true) : "";
  };
  const shades = [outline, capOf(BANDS[1]), capOf(BANDS[2]), capOf(BANDS[3])];
  return { fill: outline, outline, crease: "", top: "", shades, seamless: true };
}

const disc = (s0, s1, r, F, P, options = {}) =>
  lathe(
    [
      [s0, 0],
      [s0, r],
      [s1, r],
      [s1, 0],
    ],
    F,
    P,
    { steps: stepsFor(r, 32, 160, scaleOf(P)), ...options },
  );

const ringBand = (s0, s1, rIn, rOut, F, P, options = {}) =>
  lathe(
    [
      [s0, rIn],
      [s0, rOut],
      [s1, rOut],
      [s1, rIn],
    ],
    F,
    P,
    { steps: stepsFor(rOut, 32, 160, scaleOf(P)), hole: null, ...options },
  );

function solidOf(profile, F, P, options = {}) {
  const first = profile[0];
  const last = profile[profile.length - 1];
  const meridian = [[first[0], 0], ...profile, [last[0], 0]];
  const most = Math.max(...profile.map(([, r]) => r));
  return lathe(meridian, F, P, { steps: stepsFor(most, 32, 160, scaleOf(P)), ...options });
}

function bandOfProfile(profile, F, P, options = {}) {
  const most = Math.max(...profile.map(([, r]) => r));
  return lathe(profile, F, P, { steps: stepsFor(most, 32, 160, scaleOf(P)), ...options });
}

function silhouettePoints(profile, F, P, { samples = 72, slope: given = null, radius = null } = {}) {
  const V = viewOf(P);
  const aV = dot3(F.a, V);
  const uV = dot3(F.u, V);
  const vV = dot3(F.v, V);
  const facing = Math.atan2(vV, uV);
  const flat = Math.hypot(uV, vV) || 1e-9;
  const s0 = profile[0][0];
  const s1 = profile[profile.length - 1][0];
  const radiusAt = radius ?? ((s) => {
    let index = 1;
    while (index < profile.length - 1 && profile[index][0] < s) index++;
    const [sa, ra] = profile[index - 1];
    const [sb, rb] = profile[index];
    return ra + ((rb - ra) * (s - sa)) / (sb - sa || 1);
  });
  const side = (sign) => {
    const points = [];
    for (let step = 0; step <= samples; step++) {
      const s = s0 + ((s1 - s0) * step) / samples;
      const h = (s1 - s0) / samples / 2 || 0.01;
      const slope = given ? given(s) : (radiusAt(Math.min(s1, s + h)) - radiusAt(Math.max(s0, s - h))) / (Math.min(s1, s + h) - Math.max(s0, s - h) || 1);
      const c = (slope * aV) / flat;
      if (Math.abs(c) > 1) continue;
      points.push(pointOf(F, s, radiusAt(s), facing + sign * Math.acos(c)));
    }
    return points;
  };
  return [side(1), side(-1)];
}

const silhouetteOf = (profile, F, P, options = {}) =>
  silhouettePoints(profile, F, P, options)
    .map((points) => pathOf(points.map((point) => iso(point, P))))
    .join("");

function profileCurve(profile, { slope = null, radius = null } = {}) {
  for (let index = 1; index < profile.length; index++) if (profile[index][0] - profile[index - 1][0] <= 1e-9) throw new Error(`profileCurve: s must rise along the profile (point ${index} at s = ${profile[index][0]})`);
  const segments = curveRuns(profile);
  const s0 = profile[0][0];
  const s1 = profile[profile.length - 1][0];
  const find = (s) => {
    let lo = 0;
    let hi = profile.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (profile[mid][0] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const linear = (index, s) => {
    const [sa, ra] = profile[index];
    const [sb, rb] = profile[index + 1];
    return [ra + ((rb - ra) * (s - sa)) / (sb - sa), (rb - ra) / (sb - sa)];
  };
  const radiusAt = radius ?? ((s) => {
    const at = Math.max(s0, Math.min(s1, s));
    const index = find(at);
    return segments[index] ? segments[index].radius(at) : linear(index, at)[0];
  });
  const slopeAt = slope ?? ((s) => {
    const at = Math.max(s0, Math.min(s1, s));
    const index = find(at);
    return segments[index] ? segments[index].slope(at) : linear(index, at)[1];
  });
  return { s0, s1, radius: radiusAt, slope: slopeAt, analytic: Boolean(slope && radius) };
}

function bandsOf(profile, cuts, F, P, { slope = null, radius = null, steps, rows = 6, rims = "none", fill = "auto", samples = 72 } = {}) {
  const curve = profileCurve(profile, { slope, radius });
  const { s0, s1 } = curve;
  const stops = [s0, ...[...new Set(cuts)].filter((s) => s > s0 + 1e-6 && s < s1 - 1e-6).sort((a, b) => a - b), s1];
  const most = Math.max(...profile.map(([, r]) => r), ...stops.map((s) => curve.radius(s)));
  const n = steps ?? stepsFor(most, 32, 160, scaleOf(P));
  const knot = (s, soft) => (soft ? [s, curve.radius(s), 1] : [s, curve.radius(s)]);
  const meridianOf = (a, b) => [knot(a), ...profile.filter(([s]) => s > a + 1e-9 && s < b - 1e-9).map(([s, , soft]) => knot(s, soft)), knot(b)];
  const shading = { slope: curve.slope, radius: curve.radius, rows };
  const bands = stops.slice(0, -1).map((a, index) => {
    const b = stops[index + 1];
    const meridian = meridianOf(a, b);
    const paths = lathe(meridian, F, P, { steps: n, rims, fill, smooth: shading });
    const seam = index < stops.length - 2 ? arcOf(F, b, curve.radius(b), P, { slope: curve.slope(b) }) : "";
    return { s0: a, s1: b, profile: meridian, paths: { ...paths, outline: "" }, outline: paths.outline, seam };
  });
  const sidesOf = (from = s0, to = s1, { ends = false, count = samples } = {}) => {
    const span = [Math.max(s0, from), Math.min(s1, to)];
    const dense = Array.from({ length: count + 1 }, (_, index) => knot(span[0] + ((span[1] - span[0]) * index) / count, true));
    const points = silhouettePoints(dense, F, P, { samples: count, slope: curve.slope, radius: curve.radius });
    const rim = (s) => arcOf(F, s, curve.radius(s), P, { slope: curve.slope(s) });
    const rimsAt = ends === true ? span : ends === "first" ? [span[0]] : ends === "last" ? [span[1]] : [];
    return { d: points.map((list) => pathOf(list.map((point) => iso(point, P)))).join("") + rimsAt.map(rim).join(""), points };
  };
  return { bands, sidesOf, radius: curve.radius, slope: curve.slope, steps: n, s0, s1 };
}

function arcOf(F, s, r, P, { slope = 0, steps = 0, least = 0.02, inward = false, from = 0, to = TAU, trim = 0.3 } = {}) {
  const V = viewOf(P);
  const aV = dot3(F.a, V);
  const uV = dot3(F.u, V);
  const vV = dot3(F.v, V);
  const flat = Math.hypot(uV, vV);
  const phi = Math.atan2(vV, uV);
  const norm = Math.hypot(1, slope);
  const full = Math.abs(to - from - TAU) < 1e-9;
  let visible;
  if (flat < 1e-9) visible = (inward ? slope * aV / norm > least : -slope * aV / norm > least) ? [[phi, phi + TAU]] : [];
  else if (inward) {
    const c = (slope * aV - least * norm) / flat;
    visible = c <= -1 ? [] : c >= 1 ? [[phi, phi + TAU]] : [[phi + Math.acos(c), phi + TAU - Math.acos(c)]];
  } else {
    const c = (least * norm + slope * aV) / flat;
    visible = c >= 1 ? [] : c <= -1 ? [[phi, phi + TAU]] : [[phi - Math.acos(c), phi + Math.acos(c)]];
  }
  const at = (t) => iso(pointOf(F, s, r, t), P);
  const speed = (t) => {
    const a = at(t - 1e-3);
    const b = at(t + 1e-3);
    return Math.hypot(b[0] - a[0], b[1] - a[1]) / 2e-3;
  };
  const count = (span) => Math.max(2, Math.ceil(((steps || stepsFor(r, 24, 112)) * span) / TAU), Math.ceil((span * r * scaleOf(P)) / 1.5));
  const out = [];
  for (const [a, b] of visible) {
    if (b - a >= TAU - 1e-9 && full) {
      const n = count(TAU);
      out.push(pathOf(Array.from({ length: n }, (_, j) => at(from + (j / n) * TAU)), true));
      continue;
    }
    const pieces = full ? [[a, b, true, true]] : [];
    if (!full)
      for (let turn = -2; turn <= 2; turn++) {
        const lo = Math.max(a + turn * TAU, from);
        const hi = Math.min(b + turn * TAU, to);
        if (hi - lo > 1e-6) pieces.push([lo, hi, lo > from + 1e-9, hi < to - 1e-9]);
      }
    for (const [lo, hi, limb0, limb1] of pieces) {
      const span = hi - lo;
      const cut0 = limb0 && trim > 0 ? Math.min(span * 0.25, trim / (speed(lo) || 1)) : 0;
      const cut1 = limb1 && trim > 0 ? Math.min(span * 0.25, trim / (speed(hi) || 1)) : 0;
      const t0 = lo + cut0;
      const t1 = hi - cut1;
      const n = count(t1 - t0);
      out.push(pathOf(Array.from({ length: n + 1 }, (_, j) => at(t0 + ((t1 - t0) * j) / n))));
    }
  }
  return out.join("");
}

function circleOf(F, s, r, P, steps = 0) {
  const count = steps || stepsFor(r, 24, 112);
  return pathOf(
    Array.from({ length: count }, (_, j) => iso(pointOf(F, s, r, (j / count) * TAU), P)),
    true,
  );
}

function spokesOf(F, s, r0, r1, count, P, { phase = 0, sweep = 0, from = 0, to = TAU } = {}) {
  const lines = [];
  for (let index = 0; index < count; index++) {
    const t = phase + from + (index / count) * (to - from);
    lines.push(pathOf([iso(pointOf(F, s, r0, t), P), iso(pointOf(F, s, r1, t + sweep), P)]));
  }
  return lines.join("");
}

const fadeOf = (value, [lo, hi]) => {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo || 1e-9)));
  return t * t * (3 - 2 * t);
};

function ribsOf(F, s0, s1, r, count, P, { phase = 0, twist = 0, least = 0.12, r1 = r, fade = null, seams = false } = {}) {
  const V = viewOf(P);
  const lines = [];
  const slope = (r1 - r) / (s1 - s0 || 1);
  for (let index = 0; index < count; index++) {
    const t = phase + (index / count) * TAU;
    const radial = radialOf(F, t + twist / 2);
    const normal = unit3([radial[0] - slope * F.a[0], radial[1] - slope * F.a[1], radial[2] - slope * F.a[2]]);
    const facing = dot3(normal, V);
    const d = pathOf([iso(pointOf(F, s0, r, t), P), iso(pointOf(F, s1, r1, t + twist), P)]);
    if (fade) {
      const alpha = fadeOf(facing, fade);
      if (alpha > 0.02) lines.push({ d, alpha });
      continue;
    }
    if (facing < least) continue;
    lines.push(d);
  }
  const ends = seams ? [seams === "last" ? "" : arcOf(F, s0, r, P, { slope }), seams === "first" ? "" : arcOf(F, s1, r1, P, { slope })].filter(Boolean) : [];
  if (fade) return [...lines, ...ends.map((d) => ({ d, alpha: 1 }))];
  return [...lines, ...ends].join("");
}

function rodOut(F, from, to, r, P, { stroke = 0, ...options } = {}) {
  const pad = 0.35 / scaleOf(P);
  const ring = (s) => Array.from({ length: 48 }, (_, index) => iso(pointOf(F, s, r + pad, (index / 48) * TAU), P));
  return {
    paths: disc(from - stroke, to, r, F, P, options),
    clip: pathOf(hullOf([...ring(from), ...ring(to + stroke)]), true),
    from,
    to,
    stroke,
    reach: to + stroke,
  };
}

function dotsOf(F, s, r, count, P, { phase = 0, slope = 0, least = 0.08, all = false, fade = null } = {}) {
  const V = viewOf(P);
  const out = [];
  for (let index = 0; index < count; index++) {
    const t = phase + (index / count) * TAU;
    let alpha = 1;
    if (!all) {
      const radial = radialOf(F, t);
      const normal = unit3([radial[0] - slope * F.a[0], radial[1] - slope * F.a[1], radial[2] - slope * F.a[2]]);
      const facing = dot3(normal, V);
      if (fade) alpha = fadeOf(facing, fade);
      else if (facing < least) continue;
      if (alpha <= 0.02) continue;
    }
    const [x, y] = iso(pointOf(F, s, r, t), P);
    out.push(alpha < 1 ? [x, y, alpha] : [x, y]);
  }
  return out;
}

function facingOf(F, angle, P, slope = 0) {
  const radial = radialOf(F, angle);
  return dot3(unit3([radial[0] - slope * F.a[0], radial[1] - slope * F.a[1], radial[2] - slope * F.a[2]]), viewOf(P));
}

function fillet(points, radius, perArc = 7, { P = null, tube = 0, margin = 1.3 } = {}) {
  if (points.length < 3) return points.map((p) => [...p]);
  const V = P && tube ? viewOf(P) : null;
  const out = [[...points[0]]];
  for (let index = 1; index < points.length - 1; index++) {
    const prev = points[index - 1];
    const here = points[index];
    const next = points[index + 1];
    const into = unit3(sub3(here, prev));
    const outOf = unit3(sub3(next, here));
    const cosTurn = Math.max(-1, Math.min(1, dot3(into, outOf)));
    const turn = Math.acos(cosTurn);
    if (turn < 1e-3) {
      out.push([...here]);
      continue;
    }
    const room = Math.min(len3(sub3(here, prev)), len3(sub3(next, here))) * 0.48;
    const facing = V ? Math.abs(dot3(unit3(cross3(into, outOf)), V)) : 1;
    const bend = V ? Math.max(radius, (margin * tube) / (0.7 * Math.max(0.05, facing) ** 2)) : radius;
    const cut = Math.min(bend * Math.tan(turn / 2), room);
    const a = sub3(here, mul3(into, cut));
    const b = add3(here, mul3(outOf, cut));
    const count = Math.max(2, Math.ceil((perArc * turn) / (Math.PI / 2)));
    for (let step = 0; step <= count; step++) {
      const t = step / count;
      const p0 = lerp3(a, here, t);
      const p1 = lerp3(here, b, t);
      out.push(lerp3(p0, p1, t));
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}

function resample(points, spacing) {
  const lengths = [0];
  for (let index = 1; index < points.length; index++) lengths.push(lengths[index - 1] + len3(sub3(points[index], points[index - 1])));
  const total = lengths[lengths.length - 1];
  const count = Math.max(1, Math.round(total / spacing));
  const out = [];
  let segment = 1;
  for (let step = 0; step <= count; step++) {
    const at = (total * step) / count;
    while (segment < points.length - 1 && lengths[segment] < at) segment++;
    const a = points[segment - 1];
    const b = points[segment];
    const span = lengths[segment] - lengths[segment - 1] || 1;
    out.push(lerp3(a, b, Math.min(1, Math.max(0, (at - lengths[segment - 1]) / span))));
  }
  return out;
}

function pathLength(points) {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += len3(sub3(points[index], points[index - 1]));
  return total;
}

function cut(points, from, to) {
  const out = [];
  let walked = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    const length = len3(sub3(b, a));
    const start = walked;
    const end = walked + length;
    if (end >= from && start <= to) {
      const t0 = Math.max(0, (from - start) / (length || 1));
      const t1 = Math.min(1, (to - start) / (length || 1));
      if (!out.length) out.push(lerp3(a, b, t0));
      out.push(lerp3(a, b, t1));
    }
    walked = end;
  }
  return out;
}

const pointAlong = (points, at) => {
  const piece = cut(points, at, at + 0.01);
  return piece[0] ?? points[points.length - 1];
};

function tangentAlong(points, at) {
  const total = pathLength(points);
  const a = pointAlong(points, Math.max(0, at - 0.6));
  const b = pointAlong(points, Math.min(total, at + 0.6));
  return unit3(sub3(b, a));
}

function spiral(F, s, r0, r1, a0, a1, steps = 28) {
  const out = [];
  for (let index = 0; index <= steps; index++) {
    const t = index / steps;
    out.push(pointOf(F, s, r0 + (r1 - r0) * t, a0 + (a1 - a0) * t));
  }
  return out;
}

function arcPoints(F, s, r, a0, a1, steps = 24) {
  return Array.from({ length: steps + 1 }, (_, index) => pointOf(F, s, r, a0 + ((a1 - a0) * index) / steps));
}

return { dot3, add3, sub3, mul3, len3, unit3, cross3, lerp3, viewOf, lightOf, scaleOf, bandOf, toneOf, frameAlong, frameOf, pointOf, radialOf, tangentOf, angleToward, hullOf, runsOf, stepsFor, curveRuns, softOf, lathe, outlineOf, saddleStart, saddleOf, prismOf, stadium, sphereOf, disc, ringBand, solidOf, bandOfProfile, silhouettePoints, silhouetteOf, profileCurve, bandsOf, arcOf, circleOf, spokesOf, fadeOf, ribsOf, rodOut, dotsOf, facingOf, fillet, resample, pathLength, cut, pointAlong, tangentAlong, spiral, arcPoints };
})(k.cameraOf, k.iso, k.pathOf);
var T = (function (iso, pathOf, G) {



const LIGHT = (() => {
  const length = Math.hypot(-0.55, -0.835);
  return [-0.55 / length, -0.835 / length];
})();

const poly = (points, closed = true) => pathOf(points, closed);

const area = (points) => points.reduce((sum, [x, y], index) => {
  const [nx, ny] = points[(index + 1) % points.length];
  return sum + x * ny - nx * y;
}, 0);

function sideOf(frames) {
  const out = { left: [], right: [], shineA: [], shineB: [], shadeA: [], shadeB: [] };
  for (const { p, nx, ny, half } of frames) {
    out.left.push([p[0] + nx * half, p[1] + ny * half]);
    out.right.push([p[0] - nx * half, p[1] - ny * half]);
    const toward = nx * LIGHT[0] + ny * LIGHT[1];
    const shineAt = half * 0.44 * toward;
    const shineHalf = half * 0.24;
    out.shineA.push([p[0] + nx * (shineAt + shineHalf), p[1] + ny * (shineAt + shineHalf)]);
    out.shineB.push([p[0] + nx * (shineAt - shineHalf), p[1] + ny * (shineAt - shineHalf)]);
    const shadeAt = -half * 0.62 * toward;
    const shadeHalf = half * 0.2;
    out.shadeA.push([p[0] + nx * (shadeAt + shadeHalf), p[1] + ny * (shadeAt + shadeHalf)]);
    out.shadeB.push([p[0] + nx * (shadeAt - shadeHalf), p[1] + ny * (shadeAt - shadeHalf)]);
  }
  return out;
}

function capOf(centre, tangent, radius, inward, P) {
  const V = G.viewOf(P);
  let n1 = G.cross3(tangent, V);
  if (G.len3(n1) < 1e-6) n1 = G.frameAlong([0, 0, 0], tangent).u;
  n1 = G.unit3(n1);
  const n2 = G.unit3(G.cross3(tangent, n1));
  const steps = 28;
  const ring = Array.from({ length: steps }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    return iso(G.add3(centre, G.add3(G.mul3(n1, radius * Math.cos(angle)), G.mul3(n2, radius * Math.sin(angle)))), P);
  });
  const c = iso(centre, P);
  const probe = iso(G.add3(centre, n2), P);
  const along = (probe[0] - c[0]) * inward[0] + (probe[1] - c[1]) * inward[1];
  const from = along > 0 ? steps / 2 : 0;
  const half = (start) => Array.from({ length: steps / 2 + 1 }, (_, index) => ring[(start + index) % steps]);
  return { ring, arc: half(from), inner: half((from + steps / 2) % steps) };
}

function stripeEnd(half, centre, nx, ny, from, to) {
  const offset = (p) => (p[0] - centre[0]) * nx + (p[1] - centre[1]) * ny;
  const values = half.map(offset);
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const points = [];
  const cross = (k, level) => {
    const t = (level - values[k]) / (values[k + 1] - values[k] || 1e-9);
    return [half[k][0] + (half[k + 1][0] - half[k][0]) * t, half[k][1] + (half[k + 1][1] - half[k][1]) * t];
  };
  for (let k = 0; k < half.length; k++) {
    if (values[k] >= lo && values[k] <= hi) points.push(half[k]);
    if (k < half.length - 1) for (const level of [lo, hi]) if ((values[k] - level) * (values[k + 1] - level) < 0) points.push(cross(k, level));
  }
  const order = points.map((p) => offset(p));
  const sorted = points.map((p, index) => [p, order[index]]).sort((x, y) => (from > to ? y[1] - x[1] : x[1] - y[1]));
  return sorted.map(([p]) => p);
}

function spansOf(total, gaps, breaks, maxLength, closed) {
  const cuts = gaps
    .map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(total, Math.max(a, b))])
    .filter(([a, b]) => b - a > 1e-6)
    .sort((x, y) => x[0] - y[0]);
  const runs = [];
  let at = 0;
  for (const [a, b] of cuts) {
    if (a > at + 1e-6) runs.push([at, a, at > 0, true]);
    at = Math.max(at, b);
  }
  if (total > at + 1e-6) runs.push([at, total, at > 0, cuts.length > 0 && cuts[cuts.length - 1][1] >= total - 1e-6]);
  const pieces = [];
  for (const [from, to, gapStart, gapEnd] of runs) {
    const stops = [from, ...breaks.filter((b) => b > from + 1e-6 && b < to - 1e-6).sort((x, y) => x - y), to];
    for (let index = 0; index < stops.length - 1; index++) {
      const a = stops[index];
      const b = stops[index + 1];
      const count = Math.max(1, Math.ceil((b - a) / maxLength - 1e-9));
      for (let c = 0; c < count; c++) {
        pieces.push({
          from: a + ((b - a) * c) / count,
          to: a + ((b - a) * (c + 1)) / count,
          open0: !(index === 0 && c === 0),
          open1: !(index === stops.length - 2 && c === count - 1),
          gap0: index === 0 && c === 0 && gapStart,
          gap1: index === stops.length - 2 && c === count - 1 && gapEnd,
        });
      }
    }
  }
  if (closed && !cuts.length && pieces.length) {
    pieces[0].open0 = true;
    pieces[pieces.length - 1].open1 = true;
  }
  return pieces;
}

function runsOf(total, gaps = []) {
  const cuts = gaps
    .map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(total, Math.max(a, b))])
    .filter(([a, b]) => b - a > 1e-6)
    .sort((x, y) => x[0] - y[0]);
  const runs = [];
  let at = 0;
  for (const [a, b] of cuts) {
    if (a > at + 1e-6) runs.push([at, a]);
    at = Math.max(at, b);
  }
  if (total > at + 1e-6) runs.push([at, total]);
  return runs;
}

function crossingsOf(points, centre, axis, radius) {
  const n = G.unit3(axis);
  const out = [];
  let walked = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    const length = G.len3(G.sub3(b, a));
    const da = G.dot3(G.sub3(a, centre), n);
    const db = G.dot3(G.sub3(b, centre), n);
    if ((da <= 0 && db > 0) || (da >= 0 && db < 0)) {
      const t = da / (da - db);
      const p = G.lerp3(a, b, t);
      if (G.len3(G.sub3(p, centre)) <= radius) out.push(walked + t * length);
    }
    walked += length;
  }
  return out;
}

function ringsOf(dense, total, radiusAt, P, span, { pitch = 3, twist = 0, cross = false, fade = [0.1, 0.55], phase = 0, steps = 16 } = {}) {
  const V = G.viewOf(P);
  const [lo, hi] = span;
  const margin = twist ? 0 : Math.min(pitch * 0.35, (hi - lo) / 2);
  const from = Math.max(lo, span.real0 ? lo + margin : lo);
  const to = Math.min(hi, span.real1 ? hi - margin : hi);
  if (to <= from) return [];
  const out = [];
  const hands = twist ? (cross ? [1, -1] : [1]) : [0];
  const reach = Math.abs(twist) * Math.max(...[0, 0.5, 1].map(radiusAt));
  const first = Math.ceil((from - reach - phase) / pitch);
  const last = Math.floor((to + reach - phase) / pitch);
  const surface = (t, theta) => {
    const at = Math.max(0, Math.min(total, t));
    const c = G.pointAlong(dense, at);
    const T = G.tangentAlong(dense, at);
    let n1 = G.cross3(T, V);
    if (G.len3(n1) < 1e-6) return null;
    n1 = G.unit3(n1);
    let n2 = G.unit3(G.cross3(T, n1));
    if (G.dot3(n2, V) < 0) n2 = G.mul3(n2, -1);
    const r = radiusAt(at / (total || 1));
    const normal = G.add3(G.mul3(n1, Math.cos(theta)), G.mul3(n2, Math.sin(theta)));
    return { p: iso(G.add3(c, G.mul3(normal, r)), P), facing: G.dot3(normal, V), r };
  };
  for (let index = first; index <= last; index++) {
    const station = phase + index * pitch;
    for (const hand of hands) {
      const samples = [];
      for (let step = 0; step <= steps; step++) {
        const theta = (step / steps) * Math.PI;
        const t = station + hand * twist * radiusAt(Math.max(0, Math.min(1, station / (total || 1)))) * (step / steps - 0.5);
        samples.push({ t, theta });
      }
      for (let step = 0; step < steps; step++) {
        let a = samples[step];
        let b = samples[step + 1];
        if ((a.t < from && b.t < from) || (a.t > to && b.t > to)) continue;
        const clipTo = (x, y, edge) => ({ t: edge, theta: x.theta + ((y.theta - x.theta) * (edge - x.t)) / (y.t - x.t || 1e-9) });
        if (a.t < from) a = clipTo(a, b, from);
        if (b.t < from) b = clipTo(b, a, from);
        if (a.t > to) a = clipTo(a, b, to);
        if (b.t > to) b = clipTo(b, a, to);
        const pa = surface(a.t, a.theta);
        const pb = surface(b.t, b.theta);
        if (!pa || !pb) continue;
        const alpha = fade ? G.fadeOf((pa.facing + pb.facing) / 2, fade) : 1;
        if (alpha <= 0.02) continue;
        out.push({ d: pathOf([pa.p, pb.p]), alpha });
      }
    }
  }
  return out;
}

function tubePieces(points3, radius, P, { maxLength = 30, spacing = 2.2, closed = false, breaks = [], gaps = [], caps = true, stripes = "auto", rings = null } = {}) {
  const dense = G.resample(points3, spacing);
  const total = G.pathLength(dense);
  const radiusAt = typeof radius === "function" ? radius : () => radius;
  const k = G.scaleOf(P);
  const wide = stripes === "auto" ? Math.max(...Array.from({ length: 33 }, (_, index) => radiusAt(index / 32))) * k > 1.3 : Boolean(stripes);
  const lead = 0.5;
  const out = [];
  const looped = closed && !gaps.length;
  const wrap = (at) => (looped ? ((at % total) + total) % total : Math.max(0, Math.min(total, at)));
  const step = Math.max(0.05, Math.min(spacing, total / 4) * 0.5);
  const frameAt = (at, p, width) => {
    const a = iso(G.pointAlong(dense, wrap(at - step)), P);
    const b = iso(G.pointAlong(dense, wrap(at + step)), P);
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const length = Math.hypot(tx, ty) || 1;
    tx /= length;
    ty /= length;
    return { p, nx: -ty, ny: tx, half: width };
  };
  const partOf = (start, end) => {
    let points = G.cut(dense, Math.max(0, start), Math.min(total, end));
    if (looped && start < 0) points = [...G.cut(dense, total + start, total), ...points.slice(1)];
    if (looped && end > total) points = [...points, ...G.cut(dense, 0, end - total).slice(1)];
    let walked = looped ? start : Math.max(0, start);
    const along = points.map((point, index) => {
      if (index > 0) walked += G.len3(G.sub3(point, points[index - 1]));
      return walked;
    });
    const flat = points.map((point) => iso(point, P));
    const widths = along.map((at) => radiusAt(looped ? wrap(at) / total : Math.min(1, Math.max(0, at / total))) * k);
    const frames = flat.map((p, index) => frameAt(along[index], p, widths[index]));
    return { points, flat, widths, frames };
  };
  for (const piece of spansOf(total, gaps, breaks, maxLength, closed)) {
    const openStart = piece.open0 && (piece.from > 0 || looped);
    const openEnd = piece.open1 && (piece.to < total || looped);
    const body = partOf(openStart ? piece.from - lead : piece.from, openEnd ? piece.to + lead : piece.to);
    if (body.points.length < 2) continue;
    const stripe = openStart || openEnd ? partOf(openStart ? piece.from - 2 * lead : piece.from, openEnd ? piece.to + 2 * lead : piece.to) : body;
    const { points: part, flat, widths, frames } = body;
    const sides = sideOf(frames);
    const bands = stripe === body ? sides : sideOf(stripe.frames);
    let bodyPath = poly([...sides.left, ...sides.right.slice().reverse()]);
    let edges = pathOf(sides.left) + pathOf(sides.right);
    const ends = [!piece.open0 && !looped && (piece.from <= 1e-6 || piece.gap0), !piece.open1 && !looped && (piece.to >= total - 1e-6 || piece.gap1)];
    const capped = [ends[0] && (piece.gap0 || [caps].flat()[0]), ends[1] && (piece.gap1 || [caps].flat().at(-1))];
    const sign = Math.sign(area([...sides.left, ...sides.right.slice().reverse()]));
    const tips = [null, null];
    [0, 1].forEach((side) => {
      if (!capped[side]) return;
      const at = side ? part.length - 1 : 0;
      const other = side ? part.length - 2 : 1;
      const tangent = G.unit3(G.sub3(part[side ? at : other], part[side ? other : at]));
      const outward = side ? tangent : G.mul3(tangent, -1);
      const inward = [flat[other][0] - flat[at][0], flat[other][1] - flat[at][1]];
      const { ring, arc, inner } = capOf(part[at], tangent, widths[at] / k, inward, P);
      const oriented = Math.sign(area(ring)) === sign ? ring : ring.slice().reverse();
      bodyPath += poly(oriented);
      edges += pathOf(arc);
      const open = G.dot3(outward, G.viewOf(P)) > 0;
      if (open) edges += pathOf(inner);
      tips[side] = { half: open ? inner : arc, frame: frames[at] };
    });
    const band = (a, b, offsets) => {
      const head = tips[1] ? stripeEnd(tips[1].half, tips[1].frame.p, tips[1].frame.nx, tips[1].frame.ny, offsets(tips[1].frame)[0], offsets(tips[1].frame)[1]) : [];
      const tail = tips[0] ? stripeEnd(tips[0].half, tips[0].frame.p, tips[0].frame.nx, tips[0].frame.ny, offsets(tips[0].frame)[1], offsets(tips[0].frame)[0]) : [];
      return poly([...a, ...head, ...b.slice().reverse(), ...tail]);
    };
    const toward = ({ nx, ny }) => nx * LIGHT[0] + ny * LIGHT[1];
    const shineOffsets = (frame) => [frame.half * 0.44 * toward(frame) + frame.half * 0.24, frame.half * 0.44 * toward(frame) - frame.half * 0.24];
    const shadeOffsets = (frame) => [-frame.half * 0.62 * toward(frame) + frame.half * 0.2, -frame.half * 0.62 * toward(frame) - frame.half * 0.2];
    const ringSpan = Object.assign([openStart ? piece.from - 2 * lead : piece.from, openEnd ? piece.to + 2 * lead : piece.to], { real0: !openStart, real1: !openEnd });
    out.push({
      rings: rings ? ringsOf(dense, total, radiusAt, P, ringSpan, rings) : [],
      ringTone: rings?.tone ?? "lo",
      mid: G.pointAlong(dense, (piece.from + piece.to) / 2),
      body: bodyPath,
      shine: band(bands.shineA, bands.shineB, shineOffsets),
      shade: band(bands.shadeA, bands.shadeB, shadeOffsets),
      edges,
      wide,
      points: part,
      radii: widths.map((width) => width / k),
      ends,
      from: piece.from,
      to: piece.to,
    });
  }
  return out;
}

function ringsSvg(rings, tone = "lo") {
  const groups = new Map();
  for (const { d, alpha } of rings ?? []) {
    const level = Math.min(1, Math.round(alpha * 20) / 20);
    if (level <= 0) continue;
    groups.set(level, (groups.get(level) ?? "") + d);
  }
  return [...groups].map(([alpha, d]) => `<path class="tb-ring" data-tone="${tone}" d="${d}"${alpha < 1 ? ` opacity="${alpha.toFixed(2)}"` : ""}/>`).join("");
}

function tubeSvg(piece, { tone = "hi" } = {}) {
  const shine = piece.wide ? `<path class="tb-shine" d="${piece.shine}"/><path class="tb-shade" d="${piece.shade}"/>` : "";
  return `<g class="tb"><path class="tb-body" d="${piece.body}"/>${shine}${ringsSvg(piece.rings, piece.ringTone)}<path class="iso-line tb-edge" data-tone="${tone}" d="${piece.edges}"/></g>`;
}

return { runsOf, crossingsOf, tubePieces, ringsSvg, tubeSvg };
})(k.iso, k.pathOf, G);
// The silage baler from baler.mjs (approved 2026-12-03), split into still layers and moving parts.
// The same file runs in Node (to write the still layers and a poster frame) and in the browser (to move the parts).
// World units are centimetres. x runs from the hopper (rear) to the drawbar (front), y across (+y is the near side), z up.
// One cycle: the chamber door lifts, the bale rolls out onto the table, the two arms wrap it, the film is cut,
// the arm turns to its unloading place, and the bale rolls forward over the front roller and is let down gently in front of the machine.
function makeBaler(k, G, T, P) {
  const CH = { z: 52, h: 8 };
  const BODY = { x: -235, y: -58, w: 175, d: 116, r: 3 }, BODY_Z = 60, BODY_TOP = 160;
  const MID = { x0: -60, xm: -8, x1: 40, y: 56 }, MID_TOP = 170;
  const HOP = { x0: -305, x1: -235, z0: 92, z1: 150, y: 52 };
  const WHEEL = { x: -165, y: 72, r: 38, w: 24 };
  const DECK = { x: -22, y: -56, w: 68, d: 112, r: 2 }, DECK_Z = 222, DECK_H = 3;
  const HOOP = { x0: -18, x1: 42, y: 53, top: 306, mid: 264 };
  const WROLL = { x: -44, z: 228, r: 11, y0: -25, y1: 25 };
  const RAIL_Z = 78, RAIL_H = 8, TABLE_TOP = RAIL_Z + RAIL_H;
  const BALE_R = 26, BALE_L = 52, BALE_X = 130;
  const SLAT_TOP = TABLE_TOP + 2;
  const BALE_Z = SLAT_TOP + BALE_R;
  const DRUM_R = 9, DRUM_Z = SLAT_TOP + DRUM_R - 2, DRUM_X = BALE_X + Math.sqrt((BALE_R + DRUM_R) ** 2 - (BALE_Z - DRUM_Z) ** 2);
  const TEND = Math.round(DRUM_X + 14);
  const HUB = [BALE_X, 0], ARM_R = 54, ARM_Z = 154, ARM_T = 3.2, LEG_Z = BALE_Z - 19, TH = (44 * Math.PI) / 180;
  const DISP_H = 25, DISP_R = 10, DISP_Z = BALE_Z - DISP_H / 2;
  const HEAD = { x0: 60, x1: 172, y: 50, z0: 188, z1: 218 };
  const HB = 172;
  const CHB = { cx: 1, cz: TABLE_TOP + 29, xf: 36, w: 30, zt: 150, zb: TABLE_TOP + 2, lace: 128 };
  const BAR = { x0: 150, x1: 345, z: 44, h: 12 };
  const AZD = P.azimuth;
  const FHW = 11;                                       // half-height of the 250 mm film band once stretched
  const NB = 12;                                        // film passes over each end of the bale (6 turns of the arm, 2 rolls)

  const at = (p) => k.iso(p, P);
  const S = (paths, style) => k.solidSvg(paths, style);
  const L = (d, style) => k.lineSvg(d, style);
  const D = (pts, style) => k.dotsSvg(pts, style);
  const ALONG_Y = (o) => G.frameAlong(o, [0, 1, 0]);
  const box = (x0, y0, x1, y1, z, h, tone = "mid", extra = {}) =>
    S(k.slabOf({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), d: Math.abs(y1 - y0), r: 0.6 }, z, h, P, 2, 0.3), { tone, ...extra });
  const rotRect = (cx, cy, len, wid, ang) => {
    const c = Math.cos(ang), s = Math.sin(ang), a = len / 2, b = wid / 2;
    return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
  };
  const FILM = { className: "film" }, WRAP = { className: "wrapped" };
  const FL = (d) => k.lineSvg(d, { tone: "faint", className: "filmline" });
  const pipe = (pts, r, tone = "mid", round = r * 3, opts = {}) =>
    T.tubePieces(G.fillet(pts, round, 7), r, P, { maxLength: 400, ...opts }).map((pc) => T.tubeSvg(pc, { tone })).join("");
  const faceRect = (x0, x1, y, z0, z1) => k.pathOf([at([x0, y, z0]), at([x1, y, z0]), at([x1, y, z1]), at([x0, y, z1])], true);
  const sheet = (pts) => { const d = k.pathOf(pts.map(at), true); return { fill: d, outline: d, crease: "", top: "", shades: ["", "", "", ""] }; };
  const AZ = (AZD * Math.PI) / 180, VIEW = [Math.cos(AZ), Math.sin(AZ), 0.7];
  const cam = k.cameraOf(P), V3 = [cam.cosA * cam.cosE, cam.sinA * cam.cosE, cam.sinE];   // toward the viewer
  const depth = (p) => p[0] * V3[0] + p[1] * V3[1] + p[2] * V3[2];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f1 = (v) => Math.round(v * 10) / 10;

  function spring(a, b, r, turns, perTurn = 14) {
    const d = b.map((v, i) => v - a[i]), len = Math.hypot(...d), u = d.map((v) => v / len);
    let e1 = [u[1], -u[0], 0]; if (Math.hypot(...e1) < 1e-3) e1 = [1, 0, 0];
    const n1 = Math.hypot(...e1); e1 = e1.map((v) => v / n1);
    const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    const runs = { back: [], front: [] }; let run = [], side = null;
    const n = Math.round(turns * perTurn);
    for (let i = 0; i <= n; i++) {
      const t = i / n, th = t * turns * Math.PI * 2;
      const off = e1.map((v, j) => r * (Math.cos(th) * v + Math.sin(th) * e2[j]));
      const p = a.map((v, j) => v + d[j] * t + off[j]);
      const s = off[0] * VIEW[0] + off[1] * VIEW[1] + off[2] * VIEW[2] >= 0 ? "front" : "back";
      if (s !== side && run.length) { run.push(p); runs[side].push(k.pathOf(run.map(at))); run = []; }
      side = s; run.push(p);
    }
    if (run.length > 1) runs[side].push(k.pathOf(run.map(at)));
    return L(runs.back.join(""), { tone: "lo" }) + L(runs.front.join(""), { tone: "lo" }) + D([at(a), at(b)], { size: 0.6 });
  }
  function ribbon(e0, e1, { sag = 3, neck = 0.18, streaks = [0.3, 0.55, 0.78], twist = 0, style = "" } = {}) {
    const N = 16, tops = [], bots = [], lines = streaks.map(() => []);
    const mid = (e) => e[0].map((v, i) => (v + e[1][i]) / 2), half = (e) => e[0].map((v, i) => (v - e[1][i]) / 2);
    const [m0, m1, h0, h1] = [mid(e0), mid(e1), half(e0), half(e1)];
    for (let i = 0; i <= N; i++) {
      const t = i / N, b = 4 * t * (1 - t);
      const c = m0.map((v, j) => v + (m1[j] - v) * t - (j === 2 ? sag * b : 0));
      const sq = 1 - neck * Math.sin(Math.PI * t);
      const h = h0.map((v, j) => (v + (h1[j] - v) * t) * sq);
      const w = twist * b;
      tops.push(c.map((v, j) => v + h[j] + (j === 2 ? w : 0)));
      bots.push(c.map((v, j) => v - h[j] + (j === 2 ? w * 0.3 : 0)));
      streaks.forEach((f, n) => lines[n].push(c.map((v, j) => v + h[j] * (2 * f - 1) + (j === 2 ? w * (0.3 + 0.7 * f) : 0))));
    }
    const outline = k.pathOf([...tops, ...bots.reverse()].map(at), true);
    return `<g${style}><path class="filmsheet" d="${outline}"/>` + lines.map((l) => `<path class="filmstreak" d="${k.pathOf(l.map(at))}"/>`).join("") + "</g>";
  }
  function decal(img, x0, y, ztop, width) {
    const s = width / img.w, o = at([x0, y, ztop]), ex = at([x0 + s, y, ztop]), ez = at([x0, y, ztop - s]);
    const m = [ex[0] - o[0], ex[1] - o[1], ez[0] - o[0], ez[1] - o[1], o[0], o[1]].map((v) => +v.toFixed(4));
    return `<use href="#lg" transform="matrix(${m.join(" ")})"/>`;
  }
  function emboss(img, x0, y, ztop, width, depthMm = 2) {
    const defs = `<defs><filter id="emb-dark" color-interpolation-filters="sRGB"><feColorMatrix values="0.5 0 0 0 0  0 0.5 0 0 0  0 0 0.5 0 0  0 0 0 1 0"/></filter>`
      + `<filter id="emb-lite" color-interpolation-filters="sRGB"><feColorMatrix values="0.35 0 0 0 0.62  0 0.35 0 0 0.64  0 0 0.35 0 0.68  0 0 0 1 0"/></filter>`
      + `<filter id="emb-shadow" x="-10%" y="-40%" width="120%" height="180%"><feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.12  0 0 0 0 0.15  0 0 0 0.35 0"/><feGaussianBlur stdDeviation="3.5"/></filter></defs>`;
    const out = [defs, `<g filter="url(#emb-shadow)">${decal(img, x0 + 0.6, y, ztop - 1.2, width)}</g>`];
    const n = 10;
    for (let i = 0; i < n; i++) out.push(`<g filter="url(#emb-dark)">${decal(img, x0, y + (depthMm * i) / n, ztop, width)}</g>`);
    out.push(`<g filter="url(#emb-lite)">${decal(img, x0 - 0.15, y + depthMm, ztop + 0.3, width)}</g>`);
    out.push(decal(img, x0, y + depthMm, ztop, width));
    return out.join("");
  }

  // ---------- still parts (unchanged from the approved drawing, apart from the chamber door now moving) ----------
  function chassis() {
    const out = [`<path class="iso-halo" d="${k.haloOf({ x: -310, y: -64, w: 520, d: 128, r: 30 }, 0, 4, P)}" style="filter:blur(6px)"/>`];
    for (const y of [-50, 42]) out.push(box(-300, y, 150, y + 8, CH.z, CH.h));
    out.push(S(G.disc(-70, 70, 4, ALONG_Y([WHEEL.x, 0, WHEEL.r]), P), { tone: "mid" }));
    for (const x of [-235, -60, 40]) out.push(box(x - 2, -50, x + 2, 50, CH.z + CH.h - 2, 2));
    return out.join("");
  }
  function wheel(y) {
    const F = ALONG_Y([WHEEL.x, y - WHEEL.w / 2, WHEEL.r]);
    const out = [S(G.disc(0, WHEEL.w, WHEEL.r, F, P), { tone: "lo" })];
    out.push(k.fadedSvg(G.ribsOf(F, 1.5, WHEEL.w - 1.5, WHEEL.r, 48, P, { fade: [0.05, 0.5] }), { tone: "faint" }));
    out.push(S(G.disc(WHEEL.w, WHEEL.w + 1.5, 22, F, P), { tone: "hi" }));
    out.push(L(G.circleOf(F, WHEEL.w + 1.5, 16, P), { tone: "lo" }));
    out.push(S(G.disc(WHEEL.w + 1.5, WHEEL.w + 5, 8, F, P), { tone: "mid" }));
    out.push(D(G.dotsOf(F, WHEEL.w + 5, 5.4, 6, P, { all: true }), { size: 0.5 }));
    return out.join("");
  }
  function mudguard() {
    const y0 = WHEEL.y - 13, y1 = WHEEL.y + 13, z = WHEEL.r + 42;
    const out = [box(WHEEL.x - 44, y0, WHEEL.x + 44, y1, z, 2.4)];
    for (const x of [WHEEL.x - 44, WHEEL.x + 41.6]) out.push(box(x, y0, x + 2.4, y1, z - 14, 14));
    out.push(D([at([WHEEL.x - 30, (y0 + y1) / 2, z + 2.4]), at([WHEEL.x + 30, (y0 + y1) / 2, z + 2.4])], { size: 0.45 }));
    return out.join("");
  }
  function hopper() {
    const F = G.frameOf([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
    const poly = [[HOP.x0 - 8, HOP.z1], [HOP.x1, HOP.z1], [HOP.x1, HOP.z0 - 14], [HOP.x0 + 18, HOP.z0]];
    const out = [];
    out.push(box(HOP.x0 + 6, -18, HOP.x0 + 40, 18, CH.z + CH.h, HOP.z0 - CH.z - CH.h, "lo"));
    out.push(S(G.prismOf(F, poly, -HOP.y, HOP.y, P), { tone: "mid" }));
    out.push(L(k.onTop([[HOP.x0 - 4, -HOP.y + 4], [HOP.x1 - 3, -HOP.y + 4], [HOP.x1 - 3, HOP.y - 4], [HOP.x0 - 4, HOP.y - 4]], HOP.z1, P, true), { tone: "lo" }));
    out.push(box(HOP.x0 - 10, -HOP.y - 2, HOP.x1, -HOP.y + 1, HOP.z1, 2.4), box(HOP.x0 - 10, -HOP.y - 2, HOP.x0 - 7, HOP.y + 2, HOP.z1, 2.4));
    out.push(box(HOP.x0 - 10, HOP.y - 1, HOP.x1, HOP.y + 2, HOP.z1, 2.4));
    out.push(box(HOP.x1 - 22, HOP.y, HOP.x1 - 19, HOP.y + 1.4, HOP.z0 - 8, HOP.z1 - HOP.z0 + 6));
    const CG = G.frameOf([HOP.x0 + 22, HOP.y, CH.z + 18], [0, 1, 0], [0, 0, 1], [1, 0, 0]);
    out.push(S(G.prismOf(CG, G.stadium(11, 9, 76), 0, 5, P), { tone: "lo" }));
    out.push(L(k.sideRing([HOP.x0 + 22, HOP.y + 5, CH.z + 18], 6.5, "y", P) + k.sideRing([HOP.x0 + 22, HOP.y + 5, CH.z + 94], 5, "y", P), { tone: "mid" }));
    const g = (z) => [HOP.x0 + 22, HOP.y + 5, z];
    out.push(D([g(CH.z + 18), g(CH.z + 94), g(CH.z + 40), g(CH.z + 62)], { size: 0.55, tone: "hi" }));
    return out.join("");
  }
  function body(LOGO) {
    const out = [S(k.slabOf(BODY, BODY_Z, BODY_TOP - BODY_Z, P, 3, 0.8), { tone: "mid" })];
    const fy = BODY.y + BODY.d, x0 = BODY.x, x1 = BODY.x + BODY.w;
    out.push(box(x0, fy, x1, fy + 2.4, BODY_Z, 18));
    for (const [z, h] of [[146, 3], [86, 3]]) out.push(box(x0 + 2, fy, x1 - 2, fy + 0.5, z, h, "lo", { className: "stripe" }));
    out.push(L(k.onTop([[-220, -44], [-160, -44], [-160, 44], [-220, 44]], BODY_TOP, P, true), { tone: "lo" }));
    for (const y of [-30, 30]) out.push(box(-224, y - 4, -219, y + 4, BODY_TOP, 2.4));
    out.push(box(-176, 38, -166, 40, BODY_TOP, 2.4), D([at([-171, 40, BODY_TOP + 1.2])], { size: 0.5 }));
    for (const x of [-120, -80]) { out.push(box(x - 3, -2, x + 3, 2, BODY_TOP, 7)); out.push(L(k.sideRing([x, 2, BODY_TOP + 4.5], 1.4, "y", P), { tone: "lo" })); }
    out.push(D(Array.from({ length: 12 }, (_, i) => at([x0 + 8 + i * 14.5, fy, BODY_TOP - 2])), { size: 0.4 }));
    out.push(box(-70, fy, -60, fy + 12, BODY_Z + 14, 2.4), box(-69, fy, -67, fy + 10, BODY_Z + 4, 10));
    out.push(L(k.segment([-150, fy, BODY_Z + 18], [-150, fy, 86], P) + k.segment([-150, fy, BODY_TOP], [-150, BODY.y, BODY_TOP], P), { tone: "faint" }));
    out.push(L(k.segment([x0 + 4, fy, BODY_TOP - 4], [x1 - 4, fy, BODY_TOP - 4], P), { tone: "faint" }));
    { const w = 140, h = (w * LOGO.h) / LOGO.w, cx = -148, cz = 117.5; out.push(emboss(LOGO, cx - w / 2, fy + 0.2, cz + h / 2, w, 2.2)); }
    out.push(box(x0 + 3, fy, x0 + 13, fy + 3, BODY_Z + 4, 6, "hi"), S(G.disc(0, 1.6, 3, G.frameAlong([x1 - 12, fy + 2.4, BODY_Z + 9], [0, 1, 0]), P), { tone: "hi" }));
    out.push(D([-200, -150, -100].map((x) => at([x, fy + 2.4, BODY_Z + 12])), { size: 0.7, tone: "hi" }));
    return out.join("");
  }
  const post = (x, y, z0 = BODY_Z, z1 = MID_TOP) => box(x - 3, y - 3, x + 3, y + 3, z0, z1 - z0);
  function midBack() {   // far side of the open frame, far chamber wall, the top belt roller (the door's hinge) and the lip
    const out = [];
    for (const x of [MID.x0, MID.xm, MID.x1]) out.push(post(x, -MID.y));
    out.push(box(MID.x0, -MID.y - 3, MID.x1 + 3, -MID.y + 3, MID_TOP - 6, 6));
    out.push(box(MID.xm, -MID.y - 2, MID.x1, -MID.y + 2, 112, 4));
    for (const x of [MID.xm, MID.x1]) out.push(box(x - 3, -MID.y, x + 3, MID.y, MID_TOP - 6, 6));
    out.push(box(22, -52, 36, -40, 92, 14, "lo"));
    for (let i = 0; i < 6; i++) out.push(S(k.cylinder(24.5 + i * 2.1, -46, 0.9, 106, 3, P, 10), { tone: "hi" }));
    for (let i = 0; i < 3; i++) out.push(pipe([[25 + i * 4, -46, 109], [25 + i * 4, -46, 122 + i * 6], [14 - i * 6, -40, 132 + i * 6], [-6 - i * 8, -37, 132 + i * 6]], 1.1, "lo"));
    out.push(chamberWall(-35, -32));
    // the far half of the round chamber, seen when the door is up: the belt running round the back
    out.push(S(G.ringBand(0, 2 * CHB.w, 31, 32, ALONG_Y([CHB.cx, -CHB.w, CHB.cz]), P), { tone: "lo", className: "belt" }));
    out.push(S(G.disc(0, 2 * CHB.w, 5, ALONG_Y([CHB.xf - 5, -CHB.w, CHB.zt]), P), { tone: "lo", className: "belt" }));   // top roller: the door turns on it
    out.push(box(CHB.xf - 6, -CHB.w, CHB.xf + 4, CHB.w, TABLE_TOP - 2, 3));                                                // lip the bale rolls over
    return out.join("");
  }
  const cover = () => box(-30, -CHB.w, CHB.xf - 6, CHB.w, CHB.zt + 4, 3);
  function chamberWall(y0, y1) {
    const F = G.frameOf([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
    const poly = [[-40, 96], [-22, 74], [CHB.xf + 4, 74], [CHB.xf + 4, 160], [-22, 160], [-40, 138]];
    const out = [S(G.prismOf(F, poly, y0, y1, P), { tone: "mid" })];
    if (y1 < 0) return out.join("");
    const fy = y1;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, x = CHB.cx + Math.cos(a) * 34, z = CHB.cz + Math.sin(a) * 34;
      out.push(S(G.disc(0, 1.6, 3.2, ALONG_Y([x, fy, z]), P), { tone: "mid" }), L(G.circleOf(ALONG_Y([x, fy, z]), 1.6, 1.8, P), { tone: "lo" }));
    }
    out.push(D(Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return [CHB.cx + Math.cos(a) * 34, fy + 1.6, CHB.cz + Math.sin(a) * 34]; }).map(at), { size: 0.45, tone: "hi" }));
    const spr = [[-28, 84, 8], [CHB.xf - 6, 154, 5], [-32, 146, 4]];
    const ring = spr.flatMap(([x, z, r]) => Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return [x + Math.cos(a) * (r + 1), z + Math.sin(a) * (r + 1)]; }));
    const hull = (() => { const p = [...ring].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], up = []; for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
      for (const q of [...p].reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
      return lo.slice(0, -1).concat(up.slice(0, -1)); })();
    const cx0 = hull.reduce((a, q) => a + q[0], 0) / hull.length, cz0 = hull.reduce((a, q) => a + q[1], 0) / hull.length;
    const grow = (d) => hull.map(([x, z]) => { const l = Math.hypot(x - cx0, z - cz0); return at([x + ((x - cx0) / l) * d, fy + 2.2, z + ((z - cz0) / l) * d]); });
    out.push(L(k.pathOf(grow(0.9), true) + k.pathOf(grow(-0.9), true), { tone: "mid" }));
    out.push(D(grow(0).filter((_, i) => i % 2 === 0), { size: 0.3, tone: "lo" }));
    for (const [x, z, r] of spr) {
      out.push(S(G.disc(0, 2, r, ALONG_Y([x, fy, z]), P), { tone: "mid" }));
      out.push(D(Array.from({ length: Math.round(r * 2) }, (_, i) => { const a = (i / Math.round(r * 2)) * Math.PI * 2; return at([x + Math.cos(a) * (r - 0.8), fy + 2, z + Math.sin(a) * (r - 0.8)]); }), { size: 0.3 }));
    }
    out.push(pipe([[-12, fy + 3, 152], [-32, fy + 3, 146]], 1.2));
    out.push(spring([-12, fy + 3.5, 152], [12, fy + 3.5, 158], 1.5, 8));
    // the door's hinge pin: the door hangs from the top belt roller and swings up and forward
    out.push(S(G.disc(-0.6, 3.4, 2.6, ALONG_Y([CHB.xf - 5, fy, CHB.zt]), P), { tone: "hi" }), D([at([CHB.xf - 5, fy + 3.4, CHB.zt])], { size: 0.5 }));
    return out.join("");
  }
  function midFront() {
    const fy = MID.y;
    const out = [chamberWall(CHB.w + 1, CHB.w + 4)];
    out.push(box(24, CHB.w + 6, 36, CHB.w + 18, 122, 18, "hi"), box(22, CHB.w + 4, 24, CHB.w + 18, 118, 26));
    out.push(D([at([36, CHB.w + 9, 136]), at([36, CHB.w + 15, 136])], { size: 0.5 }));
    for (const x of [MID.x0, MID.xm, MID.x1]) out.push(post(x, fy));
    out.push(box(MID.x0, fy - 3, MID.x1 + 3, fy + 3, MID_TOP - 6, 6));
    out.push(box(MID.xm, fy - 2, MID.x1, fy + 2, 112, 4));
    out.push(D([MID.x0, MID.xm, MID.x1].map((x) => at([x, fy + 3, MID_TOP - 3])), { size: 0.5 }));
    out.push(box(MID.x0 + 3, fy + 3, MID.xm - 3, fy + 4, 116, 36, "mid"));
    out.push(box(-48, fy + 4, -26, fy + 11, 124, 22, "hi"));
    out.push(box(-45, fy + 11, -37, fy + 11.6, 136, 6, "lo"));
    out.push(D([at([-31, fy + 11, 140]), at([-31, fy + 11, 134]), at([-43, fy + 11, 129]), at([-38, fy + 11, 129])], { size: 0.7, tone: "lo" }));
    out.push(box(-54, fy + 4, -20, fy + 11, 98, 10, "mid"));
    for (let i = 0; i < 6; i++) {
      const x = -50 + i * 5.4;
      out.push(S(k.cylinder(x, fy + 7.5, 1.9, 108, 6, P, 14), { tone: "hi" }), S(k.cylinder(x, fy + 7.5, 0.8, 114, 6, P, 10), { tone: "mid" }));
    }
    for (let i = 0; i < 3; i++) out.push(pipe([[-48 + i * 10, fy + 7.5, 98], [-48 + i * 10, fy + 7.5, 86], [-20 + i * 6, fy + 3, 72], [30, fy + 3, 72]], 1.1));
    return out.join("");
  }
  function rollStand(y0, y1) {
    const F = G.frameOf([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
    const prof = [[-66, MID_TOP], [-22, MID_TOP], [-22, 202], [-38, 216], [-66, 216]];
    return S(G.prismOf(F, prof, y0, y1, P), { tone: "mid" }) + box(WROLL.x - 3, y0, WROLL.x + 3, y1, 212, WROLL.z - 212 + 3);
  }
  function wideRoll() {
    const out = [];
    const F = ALONG_Y([WROLL.x, WROLL.y0, WROLL.z]);
    out.push(S(G.disc(-6, 56, 2, F, P), { tone: "mid" }));
    out.push(S(G.disc(0, 50, WROLL.r, F, P), { tone: "hi", ...FILM }));
    out.push(S(G.ringBand(50, 50.6, 2, 3.6, F, P), { tone: "lo" }));
    out.push(L(G.circleOf(F, 50, WROLL.r - 3, P), { tone: "faint", className: "filmline" }));
    const a = [WROLL.x + WROLL.r * 0.6, WROLL.z - WROLL.r * 0.8], b = [-24, 202];
    out.push(ribbon([[a[0], WROLL.y1 - 0.5, a[1]], [a[0], WROLL.y0 + 0.5, a[1]]], [[b[0], WROLL.y1 - 4, b[1]], [b[0], WROLL.y0 + 4, b[1]]], { sag: 1.5, neck: 0.06 }));
    return out.join("");
  }
  function deck() {
    const out = [];
    for (const [x, y] of [[DECK.x + 3, -52], [DECK.x + DECK.w - 3, -52], [DECK.x + 3, 52], [DECK.x + DECK.w - 3, 52]]) out.push(post(x, y, MID_TOP, DECK_Z));
    out.push(S(k.slabOf(DECK, DECK_Z, DECK_H, P, 2, 0.4), { tone: "mid" }));
    out.push(L(k.planOutline(k.insetPlan(DECK, 3), DECK_Z + DECK_H, P, 2), { tone: "faint" }));
    out.push(D(k.dotGrid(DECK.x + 6, DECK.y + 6, 15, 26, 4.2, DECK_Z + DECK_H, P), { size: 0.3, tone: "lo" }));
    return out.join("");
  }
  const HZ = DECK_Z + DECK_H;
  const hoop = (y) => pipe([[HOOP.x0, y, HZ], [HOOP.x0, y, HOOP.top], [HOOP.x1, y, HOOP.top], [HOOP.x1, y, HZ]], 1.5, "mid", 12) +
    pipe([[HOOP.x0, y, HOOP.mid], [HOOP.x1, y, HOOP.mid]], 1.3) + D([at([HOOP.x0, y, HZ]), at([HOOP.x1, y, HZ])], { size: 0.6 });
  const crossRails = () => pipe([[HOOP.x1, -HOOP.y, HOOP.top], [HOOP.x1, HOOP.y, HOOP.top]], 1.3) + pipe([[HOOP.x1, -HOOP.y, HOOP.mid], [HOOP.x1, HOOP.y, HOOP.mid]], 1.3);
  function headBeams() {
    const out = [];
    for (const y of [-26, 26]) {
      out.push(box(MID.x1 - 3, y - 3, HEAD.x1 - 8, y + 3, HB, HEAD.z0 - 7 - HB));
      out.push(box(MID.x1 - 3, y - 3, MID.x1 + 3, y + 3, MID_TOP, HB - MID_TOP));
      out.push(pipe([[MID.x1 + 3, y, MID_TOP + 1], [MID.x1 + 30, y, HB - 1]], 1.4));
    }
    out.push(S(k.cylinder(HUB[0], HUB[1], 18, HB - 6, 6, P, 48), { tone: "lo" }));
    out.push(D(Array.from({ length: 12 }, (_, i) => { const t = (i / 12) * Math.PI * 2; return at([HUB[0] + Math.cos(t) * 15, HUB[1] + Math.sin(t) * 15, HB]); }), { size: 0.45 }));
    out.push(S(k.cylinder(HUB[0], HUB[1], 9, ARM_Z + 3, HB - 6 - ARM_Z - 3, P, 32), { tone: "mid" }));
    out.push(S(k.cylinder(HUB[0] - 24, 8, 5, HB - 14, 14, P, 24), { tone: "mid" }));
    out.push(S(k.cylinder(64, -26, 5.5, 152, HB - 152, P, 28), { tone: "lo" }), S(k.cylinder(64, -26, 2, 149, 3, P, 14), { tone: "mid" }));
    return out.join("");
  }
  function headBox() {
    const F = G.frameOf([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    const W = HEAD.y, z0 = HEAD.z0, z1 = HEAD.z1;
    const out = [box(HEAD.x0, -W + 4, HEAD.x1 + 3, W - 4, z0 - 7, 7, "lo")];
    out.push(S(G.prismOf(F, [[-W, z0], [W, z0], [W, z1 - 12], [W - 12, z1], [-W + 12, z1], [-W, z1 - 12]], HEAD.x0, HEAD.x1, P), { tone: "mid" }));
    const fx = HEAD.x1;
    out.push(S(sheet([[fx + 0.1, -W + 1, z0 + 14], [fx + 0.1, W - 1, z0 + 14], [fx + 0.1, W - 1, z0 + 20], [fx + 0.1, -W + 1, z0 + 20]]), { tone: "lo", crease: "none", className: "stripe" }));
    out.push(box(fx, -9, fx + 1, 9, z0 + 12, 10, "hi"));
    out.push(L(k.sideRing([fx, 30, z0 + 25], 5, "x", P), { tone: "lo" }), D([at([fx, 30, z0 + 25])], { size: 0.5 }));
    out.push(D([[fx, -W + 3, z0 + 3], [fx, W - 3, z0 + 3], [fx, -W + 14, z1 - 3], [fx, W - 14, z1 - 3]].map(at), { size: 0.45 }));
    const fy = W;
    out.push(L(k.segment([HEAD.x0 + 3, fy, z0 + 8], [HEAD.x1 - 3, fy, z0 + 8], P), { tone: "faint" }));
    out.push(L(k.sideRing([90, fy, 190], 7, "y", P), { tone: "lo" }), D(Array.from({ length: 6 }, (_, i) => { const t = (i / 6) * Math.PI * 2; return at([90 + Math.cos(t) * 5, fy, 190 + Math.sin(t) * 5]); }), { size: 0.45 }));
    out.push(k.lineSvg(Array.from({ length: 4 }, (_, i) => faceRect(130 + i * 9, 135 + i * 9, fy, z0 + 13, z0 + 24)).join(""), { tone: "lo" }));
    return out.join("");
  }
  function tableLegs(y) {
    const out = [];
    for (const x of [58, TEND - 8]) out.push(box(x - 3, y - 3, x + 3, y + 3, 0, RAIL_Z), S(k.slabOf({ x: x - 7, y: y - 7, w: 14, d: 14, r: 1 }, 0, 1.4, P, 2), { tone: "lo" }));
    out.push(box(58, y - 1.5, TEND - 8, y + 1.5, 30, 3));
    out.push(box(TEND - 8 - 6, y - 2, TEND - 8 - 3, y + 2, 20, 7, "lo"));   // spring clamp on the front leg
    return out.join("");
  }
  function drawbar() {
    const out = [box(BAR.x0, -7, BAR.x1, 7, BAR.z, BAR.h, "lo")];
    out.push(box(BAR.x0 - 4, -32, BAR.x0 + 6, 32, RAIL_Z - 6, 6, "mid"));
    out.push(box(BAR.x0 - 3, -8, BAR.x0 + 5, 8, BAR.z + BAR.h, RAIL_Z - 6 - BAR.z - BAR.h, "mid"));
    out.push(D([at([BAR.x0 + 5, 6, BAR.z + BAR.h + 4]), at([BAR.x0 + 5, -6, BAR.z + BAR.h + 4])], { size: 0.5 }));
    for (const z of [BAR.z, BAR.z + BAR.h - 3]) out.push(box(BAR.x1, -8, BAR.x1 + 22, 8, z, 3, "mid"));
    out.push(L(k.ring(BAR.x1 + 14, 0, 3, BAR.z + BAR.h, P, 20), { tone: "lo" }));
    for (const y of [-3, 3]) {
      out.push(pipe([[BAR.x0 + 14, y, BAR.z + BAR.h + 1.2], [BAR.x1 - 30, y, BAR.z + BAR.h + 1.2], [BAR.x1 - 18, y * 3, BAR.z + BAR.h + 6]], 1.1));
      out.push(S(G.disc(0, 5, 1.8, G.frameAlong([BAR.x1 - 18, y * 3, BAR.z + BAR.h + 6], [1, 0, 0.2]), P), { tone: "hi" }));
    }
    out.push(S(k.cylinder(300, 10, 3, 6, BAR.z - 6, P, 16), { tone: "mid" }), S(k.slabOf({ x: 292, y: 2, w: 16, d: 16, r: 1 }, 0, 2, P, 2), { tone: "lo" }));
    out.push(box(296, 7, 304, 13, BAR.z, BAR.h), S(k.cylinder(300, 10, 1.4, BAR.z + BAR.h, 9, P, 12), { tone: "mid" }), box(296, 9, 310, 11, BAR.z + BAR.h + 9, 2));
    return out.join("");
  }

  // ---------- the wrapping table: it tips toward the near side on a hinge along the near channel ----------
  const PV = [32, RAIL_Z];                                        // hinge line: x along, at y 32, z 78 (it rests on the drawbar cross beam)
  const rotYZ = (phi, y, z) => [y * Math.cos(phi) + z * Math.sin(phi), -y * Math.sin(phi) + z * Math.cos(phi)];
  function tableFrame(phi) {
    const Tt = (p) => { const [y, z] = rotYZ(phi, p[1] - PV[0], p[2] - PV[1]); return [p[0], PV[0] + y, PV[1] + z]; };
    const Rv = (v) => { const [y, z] = rotYZ(phi, v[1], v[2]); return [v[0], y, z]; };
    return { phi, Tt, Rv };
  }
  const tbox = (tf, x0, y0, x1, y1, z, h, tone = "mid", extra = {}) =>
    S(G.prismOf(G.frameOf(tf.Tt([0, 0, 0]), tf.Rv([1, 0, 0]), tf.Rv([0, 1, 0]), tf.Rv([0, 0, 1])),
      [[Math.min(y0, y1), z], [Math.max(y0, y1), z], [Math.max(y0, y1), z + h], [Math.min(y0, y1), z + h]], Math.min(x0, x1), Math.max(x0, x1), P), { tone, ...extra });
  const tplate = (tf, ring, z, h, tone) => S(G.prismOf(G.frameOf(tf.Tt([0, 0, 0]), tf.Rv([0, 0, 1]), tf.Rv([1, 0, 0]), tf.Rv([0, 1, 0])), ring, z, z + h, P), { tone });
  const tcyl = (tf, x, y, r, z, h, tone, extra = {}) => S(G.disc(0, h, r, G.frameAlong(tf.Tt([x, y, z]), tf.Rv([0, 0, 1])), P), { tone, ...extra });
  const channel = (tf, y) => tbox(tf, 20, y - 2, TEND, y + 2, RAIL_Z, RAIL_H);
  function slats(tf) {
    const out = [];
    for (const y of [-27, 27]) out.push(tbox(tf, 24, y - 1.5, DRUM_X, y + 1.5, SLAT_TOP - 4, 3, "lo"));
    for (let x = 26; x < DRUM_X - 8; x += 6.5) out.push(tbox(tf, x, -29, x + 3, 29, SLAT_TOP - 2, 2, "mid"));
    out.push(S(G.disc(-34, 34, 2, G.frameAlong(tf.Tt([26, -34, SLAT_TOP - 3]), tf.Rv([0, 1, 0])), P), { tone: "mid" }));
    return out.join("");
  }
  function drum(tf) {
    const F = G.frameAlong(tf.Tt([DRUM_X, -26, DRUM_Z]), tf.Rv([0, 1, 0]));
    return S(G.disc(-6, 58, 2, F, P), { tone: "mid" }) +
      S(G.disc(0, 52, DRUM_R, F, P), { tone: "mid", inner: k.fadedSvg(G.ribsOf(F, 1, 51, DRUM_R, 14, P, { fade: [0.05, 0.5], seams: true }), { tone: "lo" }) }) +
      S(G.disc(52, 54, DRUM_R + 1.5, F, P), { tone: "lo" }) + D(G.dotsOf(F, 54, DRUM_R - 2, 8, P, { all: true }), { size: 0.45 }) +
      [-32, 32].map((y) => tbox(tf, DRUM_X - 3, y - 2, DRUM_X + 3, y + 2, TABLE_TOP, DRUM_Z - TABLE_TOP + 2, "mid")).join("");
  }
  function cradle(tf, y, near) {   // black tipping frame under the table; its long springs pull the table back level
    const out = [tbox(tf, 98, y - 1.5, 170, y + 1.5, 60, 3, "lo")];
    for (const x of [100, 168]) out.push(tbox(tf, x - 1.5, y - 1.5, x + 1.5, y + 1.5, 63, RAIL_Z - 63, "lo"));
    out.push(pipe([[101, y, 62], [134, y, RAIL_Z - 1], [167, y, 62]].map(tf.Tt), 1.2, "lo", 2));
    out.push(D([[134, y + (near ? 1.5 : -1.5), RAIL_Z - 3], [100, y + (near ? 1.5 : -1.5), 61.5], [168, y + (near ? 1.5 : -1.5), 61.5]].map((p) => at(tf.Tt(p))), { size: 0.5, tone: "hi" }));
    const o = near ? 1 : -1, lx = TEND - 8;
    out.push(tbox(tf, 116, y - 2, 122, y + 2, 59, 4, "lo"));
    out.push(spring(tf.Tt([119, y + 3.5 * o, 60]), [lx - 6, y + 3.5 * o, 24], 2.4, 20, 14));
    return out.join("");
  }
  function cutter(tf, beta = 0) {   // the film holder and knife; it swings out on its post to let the bale go
    const x = TEND - 10, py = 34, cs = Math.cos(beta), sn = Math.sin(beta);
    const R = (px, qy) => { const dx = px - x, dy = qy - py; return [x + dx * cs - dy * sn, py + dx * sn + dy * cs]; };
    const out = [tcyl(tf, x, py, 2.4, TABLE_TOP, 3, "mid")];
    const pc = R(x + 6, 29), jc = R(x + 11.5, 23.5), jd = R(x + 11.5, 27);
    out.push(tplate(tf, rotRect(pc[0], pc[1], 16, 3, -0.6 + beta), TABLE_TOP + 3, 2, "lo"));
    out.push(beta ? tplate(tf, rotRect(jc[0], jc[1], 5, 7, beta), TABLE_TOP + 1, 4, "lo") : tbox(tf, x + 9, 20, x + 14, 27, TABLE_TOP + 1, 4, "lo"));
    out.push(D([at(tf.Tt([jd[0], jd[1], TABLE_TOP + 5]))], { size: 0.6, tone: "hi" }));
    return out.join("");
  }

  // ---------- the ramp the wrapped bale rolls down: two bent rails on a cross tube between the table's side channels ----------
  function ramp() {
    const { rail, under } = PATH, out = [];
    const top = rail[0], end = rail[rail.length - 1];
    out.push(S(G.disc(-28, 28, RAIL_R + 0.4, ALONG_Y([top[0], -28, top[1]]), P), { tone: "mid" }));               // cross tube, its ends in the channels
    for (const f of [0.3, 0.55, 0.8]) { const b = under[Math.floor(f * (under.length - 1))];                        // braces under the rails
      out.push(S(G.disc(0, 2 * RAIL_Y, 1.4, ALONG_Y([b[0], -RAIL_Y, b[1]]), P), { tone: "lo" })); }
    for (const y of [-RAIL_Y, RAIL_Y]) {
      out.push(S(k.slabOf({ x: end[0] - 9, y: y - 4, w: 12, d: 8, r: 1 }, 0, 1.2, P, 2), { tone: "lo" }));            // foot on the ground
      out.push(pipe(rail.map(([x, z]) => [x, y, z]), RAIL_R, "mid", 4));
      out.push(D([at([top[0], y, top[1] + RAIL_R + 0.4]), at([end[0] - 3, y, 1.4])], { size: 0.45 }));
    }
    return out.join("");
  }

  // ---------- chamber door: the belt across the front of the chamber, on two side arms, hinged on the top roller ----------
  const HINGE = [CHB.xf - 5, CHB.zt];
  const doorAt = (al) => (p) => { const dx = p[0] - HINGE[0], dz = p[2] - HINGE[1], c = Math.cos(al), s = Math.sin(al); return [HINGE[0] + dx * c - dz * s, p[1], HINGE[1] + dx * s + dz * c]; };
  function door(al) {
    const R = doorAt(al), out = [];
    for (const y of [-CHB.w - 1.6, CHB.w + 1.6]) out.push(pipe([[HINGE[0], y, HINGE[1]], [CHB.xf - 1, y, CHB.zt - 6], [CHB.xf - 1, y, CHB.zb + 6], [CHB.xf - 5, y, CHB.zb]].map(R), 1.3, "mid", 3));
    out.push(S(G.disc(0, 2 * CHB.w, 5, ALONG_Y(R([CHB.xf - 5, -CHB.w, CHB.zb])), P), { tone: "lo", className: "belt" }));
    out.push(S(sheet([[CHB.xf, -CHB.w, CHB.zb], [CHB.xf, CHB.w, CHB.zb], [CHB.xf, CHB.w, CHB.zt], [CHB.xf, -CHB.w, CHB.zt]].map(R)), { tone: "lo", crease: "none", className: "belt" }));
    out.push(L(Array.from({ length: 9 }, (_, i) => k.segment(R([CHB.xf + 0.1, -CHB.w + 6 + i * 6, CHB.zb + 2]), R([CHB.xf + 0.1, -CHB.w + 6 + i * 6, CHB.zt - 2]), P)).join(""), { tone: "faint" }));
    out.push(S(sheet([[CHB.xf + 0.15, -CHB.w, CHB.lace], [CHB.xf + 0.15, CHB.w, CHB.lace], [CHB.xf + 0.15, CHB.w, CHB.lace + 2.6], [CHB.xf + 0.15, -CHB.w, CHB.lace + 2.6]].map(R)), { tone: "hi", crease: "none" }));
    out.push(D(Array.from({ length: 20 }, (_, i) => at(R([CHB.xf + 0.2, -CHB.w + 1.5 + i * 3, CHB.lace + (i % 2 ? 0.6 : 2)]))), { size: 0.35 }));
    return out.join("");
  }

  // ---------- the turning arm ----------
  const tipAt = (th, sign) => [HUB[0] - Math.sin(th) * ARM_R * sign, HUB[1] + Math.cos(th) * ARM_R * sign];
  const outwardAt = (th, sign) => [-Math.sin(th) * sign, Math.cos(th) * sign];
  const alongAt = (th) => [Math.cos(th), Math.sin(th)];
  const CORNER = 16;
  const dispAt = (th, sign) => { const [x, y] = tipAt(th, sign), [ox, oy] = outwardAt(th, sign); return [x + ox * 15, y + oy * 15]; };
  function armLeg(th, sign) {
    const [x, y] = tipAt(th, sign), [ox, oy] = outwardAt(th, sign), [cx, cy] = dispAt(th, sign), along = alongAt(th);
    const ang = Math.atan2(oy, ox), zt = DISP_Z + DISP_H + 1;
    const plate = (z) => S(k.extrude(rotRect(x + ox * 11, y + oy * 11, 30, 24, ang), z, 2.4, P), { tone: "lo" });
    const out = [pipe([[x, y, ARM_Z - CORNER], [x, y, LEG_Z]], ARM_T, "hi", 6, { caps: false })];
    out.push(S(k.extrude(rotRect(x, y, 9, 9, th), LEG_Z - 3, 3, P), { tone: "hi" }));
    out.push(plate(DISP_Z - 4));
    const px = x + ox * 6, py = y + oy * 6;
    const rollers = [-1, 1].map((s) => [px + along[0] * 6 * s, py + along[1] * 6 * s]);
    for (const [gx, gy] of rollers) out.push(S(k.cylinder(gx, gy, 2.6, DISP_Z - 1.6, DISP_H + 2.6, P, 18), { tone: "mid", crease: "none" }));
    out.push(spring([px - along[0] * 11, py - along[1] * 11, DISP_Z - 1.6], [px - along[0] * 11, py - along[1] * 11, zt], 1.5, 9));
    out.push(S(k.cylinder(cx, cy, DISP_R, DISP_Z, DISP_H, P, 64), { tone: "hi", crease: "none", ...FILM }));
    out.push(S(k.cylinder(cx, cy, 3, DISP_Z + DISP_H, 0.4, P, 20), { tone: "lo" }));
    out.push(plate(zt));
    out.push(D([at([x + ox * 2, y + oy * 2, zt + 2.4]), at([x + ox * 22, y + oy * 22, zt + 2.4])], { size: 0.5 }));
    for (const [gx, gy] of rollers) out.push(S(k.cylinder(gx, gy, 3.4, zt + 2.4, 2, P, 24), { tone: "mid" }), L(k.knurl(gx, gy, 3.4, zt + 2.4, zt + 4.4, 14, P), { tone: "lo" }));
    out.push(S(k.cylinder(cx, cy, 2.2, zt + 2.4, 1.6, P, 16), { tone: "mid" }));
    out.push(S(k.cylinder(cx, cy, 1, zt + 4, 12, P, 10), { tone: "mid" }));
    out.push(S(k.extrude(rotRect(cx, cy, 11, 2, th), zt + 16, 2, P), { tone: "mid" }));
    return out.join("");
  }
  function armBar(th) {
    const [a, b] = [tipAt(th, 1), tipAt(th, -1)], along = alongAt(th);
    const out = [pipe([[a[0], a[1], ARM_Z - CORNER], [a[0], a[1], ARM_Z], [b[0], b[1], ARM_Z], [b[0], b[1], ARM_Z - CORNER]], ARM_T, "hi", 10, { caps: false })];
    out.push(S(k.extrude(rotRect(HUB[0], HUB[1], 26, 12, th + Math.PI / 2), ARM_Z + 1, 3, P), { tone: "mid" }));
    out.push(D([-1, 1].flatMap((s) => [-1, 1].map((t) => at([HUB[0] - Math.sin(th) * 9 * s + along[0] * 4 * t, HUB[1] + Math.cos(th) * 9 * s + along[1] * 4 * t, ARM_Z + 4]))), { size: 0.5 }));
    return out.join("");
  }
  // film from a roll to the bale: it leaves the trailing side of the stretch rollers and meets the bale at the corner it wraps round
  const HX = Math.sqrt(BALE_R ** 2 - FHW ** 2) - 1, HY = BALE_L / 2 - 1;
  function filmRun(th, sign, c, alpha) {
    const [x, y] = tipAt(th, sign), [ox, oy] = outwardAt(th, sign), along = alongAt(th);
    const ex = x + ox * 6 + along[0] * 8.6 * sign, ey = y + oy * 6 + along[1] * 8.6 * sign;
    const corners = [[c[0] - HX, c[1] - HY], [c[0] + HX, c[1] - HY], [c[0] + HX, c[1] + HY], [c[0] - HX, c[1] + HY]];
    const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    let best = null;
    for (const C of corners) {   // a tangent corner has every other corner on one side of the line from the roll
      const d = [C[0] - ex, C[1] - ey], sides = corners.filter((o) => o !== C).map((o) => Math.sign(cross(d, [o[0] - ex, o[1] - ey])));
      if (!(sides.every((s) => s >= 0) || sides.every((s) => s <= 0))) continue;
      if (cross([C[0] - c[0], C[1] - c[1]], [ex - C[0], ey - C[1]]) > 0) best = C;
    }
    if (!best) return { svg: "", depth: 0 };
    const style = alpha < 0.999 ? ` style="opacity:${f1(alpha * 100) / 100}"` : "";
    const svg = ribbon([[ex, ey, c[2] + DISP_H / 2], [ex, ey, c[2] - DISP_H / 2]], [[best[0], best[1], c[2] + FHW], [best[0], best[1], c[2] - FHW]], { sag: 0.6, neck: 0.06, style });
    return { svg, depth: depth([(ex + best[0]) / 2, (ey + best[1]) / 2, c[2]]) };
  }

  // ---------- the bale: bound in 500 mm film from the chamber, its ends wrapped band by band with 250 mm film ----------
  const PROF = [[0, BALE_R - 4], [0.6, BALE_R - 2, 1], [2, BALE_R - 0.5, 1], [3.4, BALE_R, 1], [BALE_L - 3.4, BALE_R, 1], [BALE_L - 2, BALE_R - 0.5, 1], [BALE_L - 0.6, BALE_R - 2, 1], [BALE_L, BALE_R - 4]];
  const CHOP = (() => { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;   // chopped maize on the open end, fixed in the bale
    return Array.from({ length: 46 }, () => { const rr = 20.5 * Math.sqrt(r()), a = r() * Math.PI * 2; return [rr * Math.cos(a), rr * Math.sin(a), r() < 0.55 ? 0 : 1]; }); })();
  function poseFrame(pose) {   // axis a, and u, v across the end face (u, v turn with the bale's spin)
    const ps = pose.psi, a = [0, Math.cos(ps), -Math.sin(ps)], u0 = [1, 0, 0], v0 = [0, Math.sin(ps), Math.cos(ps)];
    const cs = Math.cos(pose.spin), sn = Math.sin(pose.spin);
    return { a, u0, v0, u: add(mul(u0, cs), mul(v0, sn)), v: add(mul(u0, -sn), mul(v0, cs)) };
  }
  function baleSvg(pose, { passes = 0, spinLay = [], halo = false } = {}) {
    const { c } = pose, fr = poseFrame(pose), { a } = fr;
    const F = G.frameAlong(sub(c, mul(a, BALE_L / 2)), a);
    const solid = G.solidOf(PROF, F, P);
    const out = [];
    if (halo) {   // its shadow on the ground, as it comes down
      const lying = Math.abs(pose.psi) < 0.01, ho = halo === true ? 1 : halo;
      const fp = lying ? { x: c[0] - BALE_R, y: c[1] - BALE_L / 2 - 2, w: 2 * BALE_R, d: BALE_L + 4, r: 14 } : { x: c[0] - BALE_R, y: c[1] - BALE_R, w: 2 * BALE_R, d: 2 * BALE_R, r: BALE_R - 1 };
      out.push(`<path class="iso-halo" d="${k.haloOf(fp, 0, 0.1, P)}"${ho < 0.999 ? ` style="opacity:${f1(ho * 100) / 100}"` : ""}/>`);
    }
    out.push(S(solid, { tone: "hi", ...WRAP, inner: FL([13, 26, 39].map((s) => G.arcOf(F, s, BALE_R, P)).join("")) }));
    const w = Math.min(1, passes / NB);
    // the end that faces the viewer
    const e = dot(a, V3) > 0 ? 1 : -1, n = mul(a, e), fc = add(c, mul(a, e * (BALE_L / 2 + 0.15))), fr2 = BALE_R - 4;
    if (dot(n, V3) > 0.02) {
      const P3 = (uu, vv) => at(add(fc, add(mul(fr.u, uu), mul(fr.v, vv))));
      const ring = Array.from({ length: 40 }, (_, i) => { const t = (i / 40) * Math.PI * 2; return P3(fr2 * Math.cos(t), fr2 * Math.sin(t)); });
      out.push(`<path class="maize" d="${k.pathOf(ring, true)}"/>`);
      const bits = [[], []];
      for (const [uu, vv, kind] of CHOP) bits[kind].push(P3(uu, vv));
      out.push(D(bits[0], { size: 0.55, tone: "lo" }).replace('class="iso-dots"', 'class="iso-dots chop0"'), D(bits[1], { size: 0.4, tone: "lo" }).replace('class="iso-dots"', 'class="iso-dots chop1"'));
      for (let i = 0; i < NB; i++) {
        const f = Math.max(0, Math.min(1, passes - i));
        if (f <= 0) break;
        const ang = pose.spin - spinLay[i], cs = Math.cos(ang), sn = Math.sin(ang);
        const du = add(mul(fr.u0, cs), mul(fr.v0, sn)), dv = add(mul(fr.u0, -sn), mul(fr.v0, cs));   // the band lies along du
        const Lh = Math.sqrt(fr2 * fr2 - FHW * FHW), W = (uu, vv) => at(add(fc, add(mul(du, uu), mul(dv, vv))));
        const arc = (u1, v1, v2) => { const t0 = Math.atan2(v1, u1), o = []; let t1 = Math.atan2(v2, u1); if (t1 - t0 > Math.PI) t1 -= 2 * Math.PI; else if (t0 - t1 > Math.PI) t1 += 2 * Math.PI; for (let j = 0; j <= 6; j++) { const t = t0 + ((t1 - t0) * j) / 6; o.push(W(fr2 * Math.cos(t), fr2 * Math.sin(t))); } return o; };
        const len = f < 1 ? -Lh + 2 * Lh * f : Lh;   // the newest band is laid across the face as the roll passes
        const pts = f < 1 ? [W(-Lh, FHW), W(len, FHW), W(len, -FHW), W(-Lh, -FHW), ...arc(-Lh, -FHW, FHW)] : [W(-Lh, FHW), W(Lh, FHW), ...arc(Lh, FHW, -FHW), W(-Lh, -FHW), ...arc(-Lh, -FHW, FHW)];
        out.push(`<path class="filmband" d="${k.pathOf(pts, true)}"/>`);
        if (i >= passes - 3) out.push(`<path class="filmedge" d="${k.pathOf([W(-Lh, FHW), W(len, FHW)])}${k.pathOf([W(-Lh, -FHW), W(len, -FHW)])}"/>`);
      }
    }
    if (w > 0) {
      out.push(`<path class="wrapveil" d="${solid.fill}" style="opacity:${f1(w * 0.3 * 100) / 100}"/>`);
      const sheen = Array.from({ length: 9 }, (_, i) => { const s = -BALE_L / 2 + 5 + i * 5.2, t = 0.95; return at(add(c, add(mul(a, s), add(mul(fr.u0, Math.cos(t) * (BALE_R + 0.2)), mul(fr.v0, Math.sin(t) * (BALE_R + 0.2)))))); });
      out.push(`<path class="filmshine" style="opacity:${f1(w * 90) / 100}" d="${k.pathOf(sheen)}"/>`);
    }
    return out.join("");
  }

  // ---------- one cycle ----------
  const CYCLE = 24;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const span = (t, a, b) => clamp01((t - a) / (b - a));
  const ease = (u) => u * u * (3 - 2 * u);
  const easeSin = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u);
  const DOOR_UP = (100 * Math.PI) / 180, TURNS = 6, SWING = (70 * Math.PI) / 180;
  const W0 = 4.6, W1 = 12.6;                                   // wrapping starts and stops
  const R0 = 14.0, R1 = 21.0;                                  // the bale rolls off and is let down
  function armProgress(t) {   // 0..1 over the wrap with a soft start and a slower stop
    const u = span(t, W0, W1), A = 0.1, B = 0.14, vmax = 1 / (1 - A / 2 - B / 2);
    if (u <= A) return (vmax * u * u) / (2 * A);
    if (u >= 1 - B) { const r = 1 - u; return 1 - (vmax * r * r) / (2 * B); }
    return vmax * (A / 2 + (u - A));
  }
  const SPIN_ROLL = -(BALE_X - CHB.cx) / BALE_R;               // the bale turns as it rolls out of the chamber
  const SPIN_LAY = Array.from({ length: NB }, (_, i) => SPIN_ROLL + ((i + 0.5) * Math.PI) / NB);
  const PASS_SPIN = Math.PI / NB;
  const SPIN_WRAPPED = SPIN_ROLL + NB * PASS_SPIN;
  // the path of the bale's centre (x, z) from the table to the ground in front: over the front roller, then down, then a short roll
  const GROUND = [240, 0, BALE_R];
  const RAIL_Y = 16, RAIL_R = 2.1, RO = BALE_R + RAIL_R;     // the ramp: two bent rails from under the front roller to the ground
  const PATH = (() => {
    const DR = BALE_R + DRUM_R, a0 = Math.atan2(BALE_X - DRUM_X, BALE_Z - DRUM_Z), a1 = (60 * Math.PI) / 180, pts = [];
    for (let i = 0; i <= 30; i++) { const a = a0 + ((a1 - a0) * i) / 30; pts.push([DRUM_X + DR * Math.sin(a), DRUM_Z + DR * Math.cos(a)]); }
    const reach = Math.sqrt(RO * RO - (BALE_R - RAIL_R) ** 2), xe = GROUND[0] - reach - 10;
    const p0 = pts[pts.length - 1], p1 = [xe, BALE_R + 2 * RAIL_R], m0 = [Math.cos(a1) * 90, -Math.sin(a1) * 90], m1 = [70, 0], herm = [p0];
    for (let i = 1; i <= 60; i++) {
      const s = i / 60, s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
      herm.push([0, 1].map((j) => h00 * p0[j] + h10 * m0[j] + h01 * p1[j] + h11 * m1[j]));
    }
    pts.push(...herm.slice(1));
    for (let i = 1; i <= 10; i++) { const x = xe + (reach * i) / 10; pts.push([x, RAIL_R + Math.sqrt(RO * RO - (x - xe) ** 2)]); }   // over the rail ends
    for (let i = 1; i <= 6; i++) pts.push([xe + reach + ((GROUND[0] - xe - reach) * i) / 6, BALE_R]);
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    // the rail is the curve the bale's underside rolls on, starting where it clears the roller
    const rail = [[DRUM_X + 6, TABLE_TOP - 2]], under = [];
    for (let i = 0; i < herm.length; i++) {
      const a = herm[Math.max(0, i - 1)], b = herm[Math.min(herm.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz);
      const q = [herm[i][0] + (RO * dz) / n, herm[i][1] - (RO * dx) / n];
      if (Math.hypot(q[0] - DRUM_X, q[1] - DRUM_Z) >= DRUM_R + RAIL_R + 1 && q[1] < rail[rail.length - 1][1] + 12) { rail.push(q); under.push([q[0] + (3.6 * dz) / n, q[1] - (3.6 * dx) / n]); }
    }
    return { pts, len, total: len[len.length - 1], rail, under };
  })();
  function pathAt(s) {
    const { pts, len } = PATH;
    let i = 1; while (i < len.length - 1 && len[i] < s) i++;
    const f = clamp01((s - len[i - 1]) / (len[i] - len[i - 1] || 1));
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
  }
  const groundPose = { c: GROUND, psi: 0, spin: SPIN_WRAPPED - PATH.total / BALE_R };
  function stateAt(tIn) {
    const t = ((tIn % CYCLE) + CYCLE) % CYCLE;
    const st = { t, phi: 0 };
    st.door = DOOR_UP * (ease(span(t, 0.4, 1.6)) - ease(span(t, 3.8, 4.8)));
    const prog = armProgress(t);
    // the arm wraps, then keeps turning to its unloading place (bar across the table), then on round to where it starts
    st.th = TH + prog * TURNS * 2 * Math.PI + (Math.PI - TH) * ease(span(t, 13.0, 14.0)) + (Math.PI + TH) * ease(span(t, 21.0, 22.6));
    st.passes = prog * TURNS * 2;
    st.film = t < W0 || t > 13 ? 0 : Math.min(clamp01((st.passes - 0.05) / 0.35), 1 - span(t, 12.6, 13.0));
    st.swing = SWING * (ease(span(t, 13.1, 13.8)) - ease(span(t, 21.0, 21.7)));
    st.ground = t < 1.4 ? 1 - ease(span(t, 0.1, 1.3)) : 0;      // last cycle's bale, which the machine leaves behind
    let pose, mode = "table";
    if (t < 1.6) pose = { c: [CHB.cx, 0, CHB.cz], psi: 0, spin: 0 }, mode = "chamber";
    else if (t < 3.8) {
      const u = easeIO3(span(t, 1.6, 3.8)), x = CHB.cx + (BALE_X - CHB.cx) * u;
      pose = { c: [x, 0, CHB.cz + (BALE_Z - CHB.cz) * u], psi: 0, spin: -(x - CHB.cx) / BALE_R };
      mode = x < 60 ? "chamber" : "table";
    } else if (t < R0) pose = { c: [BALE_X, 0, BALE_Z], psi: 0, spin: SPIN_ROLL + st.passes * PASS_SPIN };
    else {
      const s = PATH.total * easeSin(span(t, R0, R1)), [x, z] = pathAt(s);
      pose = { c: [x, 0, z], psi: 0, spin: SPIN_WRAPPED - s / BALE_R };
      // behind the roller's top the roller hides the bale; past it the bale is in front of the roller
      mode = x > DRUM_X || (x - DRUM_X) * 0.509 + (z - DRUM_Z) * 0.5 > 0 ? "roll" : "table";
      st.halo = clamp01(1 - (z - BALE_R) / 30);
    }
    st.pose = pose; st.mode = mode;
    return st;
  }
  function easeIO3(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

  // every moving layer for one moment, as SVG strings keyed by slot
  const cache = {};
  function slots(st) {
    const tf = tableFrame(0);
    if (!cache.tBack) { cache.tBack = cradle(tf, -34, false) + channel(tf, -30) + slats(tf); cache.tDrum = drum(tf); cache.tNear = channel(tf, 30) + cradle(tf, 34, true); }
    const ck = f1(st.swing * 100);
    if (cache.ck !== ck) { cache.ck = ck; cache.cut = cutter(tf, st.swing); }
    const out = { tback: cache.tBack, tdrum: cache.tDrum, tnear: cache.tNear, cutter: cache.cut, back: "", chamber: "", roll: "", bar: armBar(st.th), front: "", late: "", clip: "" };
    const bc = st.pose.c, bd = depth(bc);
    const bale = baleSvg(st.pose, { passes: st.passes, spinLay: SPIN_LAY, halo: st.halo > 0.01 ? st.halo : false });
    const legs = [1, -1].map((s) => { const [x, y] = dispAt(st.th, s); return { s, d: depth([x, y, DISP_Z]) }; });
    const runs = st.film > 0 ? [1, -1].map((s) => filmRun(st.th, s, bc, st.film)) : [];
    for (const r of runs) if (r.depth < bd) out.back += r.svg;
    for (const l of legs) if (l.d < bd) out.back += armLeg(st.th, l.s);
    for (const r of runs) if (r.depth >= bd) out.front += r.svg;
    for (const l of legs) if (l.d >= bd) out.front += armLeg(st.th, l.s);
    out.chamber = (st.mode === "roll" ? "" : bale) + (st.door > 0.001 || st.mode === "chamber" ? door(st.door) : door(0));
    if (st.mode === "roll") out.roll = bale;
    if (st.ground > 0.001) out.late = `<g style="opacity:${f1(st.ground * 100) / 100}">${baleSvg(groundPose, { passes: NB, spinLay: SPIN_LAY, halo: true })}</g>`;
    return out;
  }
  // the still layers, in painter's order, with the moving slots between them
  function layers(LOGO) {
    return [
      ["s0", chassis() + wheel(-WHEEL.y) + hopper() + body(LOGO) + midBack()],
      ["m-cover", cover()],
      ["s1", wheel(WHEEL.y) + mudguard()],
      ["m-front", midFront()],
      ["m-stand", rollStand(-30, -27) + wideRoll() + rollStand(27, 30) + deck()],
      ["s2", hoop(-HOOP.y)],
      ["m-rails", crossRails() + hoop(HOOP.y)],
      ["s3", tableLegs(-34)],
      ["@tback"],
      ["m-beams", headBeams()],
      ["@back"], ["@chamber"], ["@bar"],
      ["s4", headBox()],
      ["@tdrum"], ["s-ramp", ramp()], ["@roll"], ["@tnear"],
      ["s5", tableLegs(34)],
      ["@cutter"], ["@front"], ["@late"],
    ];
  }
  const MASKED = ["m-cover", "m-front", "m-stand", "m-rails", "m-beams"];
  const dispScreen = (th) => [1, -1].map((s) => { const [x, y] = dispAt(th, s); return { s, p: at([x, y, DISP_Z + DISP_H / 2]), d: depth([x, y, DISP_Z]) }; });
  const anchors = () => ({ wide: at([WROLL.x, WROLL.y1 - 8, WROLL.z + WROLL.r]) });
  return { _path: PATH, stateAt, slots, layers, MASKED, CYCLE, dispScreen, anchors, baleSvg, door, tableFrame, groundPose, constants: { BALE_X, BALE_Z, BALE_R, BALE_L, TABLE_TOP, RAIL_Z, TEND, DISP_Z, DISP_H, DISP_R, ARM_R, HUB, TH, PV } };
}

var P = {"origin":[374.6263651367876,319.67912206453894],"scale":0.8264226776735915,"azimuth":54,"elevation":30};
var B = makeBaler(k, G, T, P);
var W = 640, H = 440, START = 3.4, STILL = 8.2;
var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
var mounts = Array.prototype.slice.call(document.querySelectorAll("[data-baler]"));
if (!mounts.length || !window.fetch) return;
var started = false;
function start() {   // the drawing is fetched only when a baler first comes near the screen
  if (started) return; started = true;
  fetch(mounts[0].getAttribute("data-baler")).then(function (r) { return r.text(); }).then(function (txt) {
    mounts.forEach(function (m, i) { run(m, txt.split("__ID__").join("b" + i), "b" + i); });
  }).catch(function () {});
}
if (!window.IntersectionObserver) start();
else { var near = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { near.disconnect(); start(); } }, { rootMargin: "400px" }); mounts.forEach(function (m) { near.observe(m); }); }
function run(m, txt, id) {
  var host = m.querySelector("[data-stage]") || m;
  host.innerHTML = txt;
  var svg = host.querySelector("svg"), slots = {}, last = {};
  Array.prototype.forEach.call(svg.querySelectorAll("[data-slot]"), function (g) { slots[g.getAttribute("data-slot")] = g; });
  var clip = svg.querySelector("[data-clip]"), lead = m.querySelector("[data-lead]"), dot = m.querySelector("[data-lead-dot]");
  var clipId = "clp-" + id;
  function draw(t) {
    var st = B.stateAt(t), sl = B.slots(st);
    for (var s in slots) { var v = (sl[s] || "").split("__CLIP__").join(clipId); if (v !== last[s]) { slots[s].innerHTML = v; last[s] = v; } }
    if (sl.clip !== last.clip) { clip.setAttribute("d", sl.clip); last.clip = sl.clip; }
    if (lead) {   // the pin for the 250 mm film follows the roll nearest the viewer
      var ds = B.dispScreen(st.th).sort(function (a, b) { return b.d - a.d; })[0], x = (ds.p[0] / W) * 100, y = (ds.p[1] / H) * 100;
      lead.setAttribute("d", lead.getAttribute("data-from") + "L" + x.toFixed(2) + " " + y.toFixed(2));
      if (dot) { dot.setAttribute("cx", x.toFixed(2)); dot.setAttribute("cy", y.toFixed(2)); }
    }
  }
  if (reduce) { draw(STILL); return; }
  var t = START, prev = 0, on = false, raf = 0;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - prev < 30) return;               // about 30 frames a second is smooth enough and kind to phones
    var dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0;
    prev = now; t += dt; draw(t);
  }
  draw(t);
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.isIntersecting && !on) { on = true; prev = 0; raf = requestAnimationFrame(tick); }
      else if (!e.isIntersecting && on) { on = false; cancelAnimationFrame(raf); }
    });
  }, { rootMargin: "60px" });
  io.observe(m);
  document.addEventListener("visibilitychange", function () { if (document.hidden && on) { cancelAnimationFrame(raf); on = false; } else if (!document.hidden) { io.unobserve(m); io.observe(m); } });
}
})();
