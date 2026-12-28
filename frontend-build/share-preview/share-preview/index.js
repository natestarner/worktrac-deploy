let node_fs = require("node:fs");
let node_path = require("node:path");
// src/components/routines/sharedRoutine.js
function routineFromShared(shared) {
	const exerciseById = /* @__PURE__ */ new Map();
	const keyOf = ({ exerciseName, imageKey, trackingType, primaryMuscles, countsTowardMuscles, distanceStyle }) => {
		const key = `shared:${trackingType ?? ""}:${exerciseName}`;
		const held = exerciseById.get(key);
		if (!held || !held.primaryMuscles && primaryMuscles) exerciseById.set(key, {
			id: key,
			name: exerciseName,
			imageKey: imageKey ?? null,
			trackingType,
			primaryMuscles,
			countsTowardMuscles,
			distanceStyle
		});
		return key;
	};
	const exercises = (shared?.exercises ?? []).map((step, i) => {
		const key = keyOf(step);
		return {
			id: `shared-${i}`,
			exerciseId: key,
			exerciseName: step.exerciseName,
			section: step.section,
			stepMode: step.stepMode,
			durationSeconds: step.durationSeconds,
			restAfterSeconds: step.restAfterSeconds,
			note: step.note,
			circuitId: step.circuitId ?? null,
			alternatives: (step.alternatives ?? []).map((other) => ({
				exerciseId: keyOf(other),
				exerciseName: other.exerciseName,
				note: other.note
			}))
		};
	});
	return {
		routine: {
			id: `shared-${shared?.code ?? ""}`,
			name: shared?.name ?? "",
			routineType: shared?.routineType,
			rounds: shared?.rounds,
			roundRestSeconds: shared?.roundRestSeconds,
			roundRestUntilReady: shared?.roundRestUntilReady,
			circuits: shared?.circuits,
			family: false,
			tags: shared?.tags,
			suggestedTagOff: shared?.suggestedTagOff,
			exercises
		},
		exerciseById
	};
}
new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
new Intl.NumberFormat(void 0, { maximumFractionDigits: 0 });
new Intl.NumberFormat(void 0, { maximumFractionDigits: 2 });
var WARMUP = "warmup";
var MAIN = "main";
var COOLDOWN = "cooldown";
var SECTION_NAMES = {
	[WARMUP]: "Warm-up",
	[MAIN]: "Workout",
	[COOLDOWN]: "Cool-down"
};
function sectionOf(step) {
	return step?.section === "warmup" || step?.section === "cooldown" ? step.section : MAIN;
}
var isSelfPaced = (routine) => routine?.routineType === "standard" || routine?.timed === false;
function circuitsOf(routine) {
	if (routine?.circuits?.length > 0) return routine.circuits;
	return [{
		id: null,
		name: null,
		rounds: isSelfPaced(routine) ? 1 : roundsOf(routine),
		oneAtATime: false,
		roundRestSeconds: routine?.roundRestSeconds ?? null,
		roundRestUntilReady: routine?.roundRestUntilReady === true,
		restAfterSeconds: null,
		restAfterUntilReady: false
	}];
}
function circuitIndexOf(step, circuits) {
	const i = circuits.findIndex((c) => c.id === (step?.circuitId ?? null));
	return i === -1 ? circuits.length - 1 : i;
}
function isLoose(circuit, count, timed = true) {
	if (circuit.boxed) return false;
	return timed ? !circuit.name?.trim() && (circuit.rounds < 2 || count === 1) : circuit.rounds < 2;
}
function circuitName(circuits, i, counts, only, timed = true) {
	const own = circuits[i].name?.trim();
	if (own) return own;
	if (!timed) return loopName(circuits, i, counts, only);
	if (circuits.length < 2) return null;
	if (isLoose(circuits[i], counts[i])) return counts[i] === 1 ? only ?? null : null;
	const boxes = circuits.map((_, n) => n).filter((n) => !isLoose(circuits[n], counts[n]));
	return boxes.length > 1 ? `Circuit ${boxes.indexOf(i) + 1}` : "Circuit";
}
var loopWord = (circuit, count) => count === 2 && !circuit.oneAtATime ? "superset" : "circuit";
function loopName(circuits, i, counts, only) {
	if (circuits[i].rounds < 2) return null;
	if (counts[i] === 1) return only;
	const word = (n) => loopWord(circuits[n], counts[n]) === "superset" ? "Superset" : "Circuit";
	const same = circuits.map((_, n) => n).filter((n) => circuits[n].rounds > 1 && counts[n] > 1 && word(n) === word(i));
	return same.length > 1 ? `${word(i)} ${same.indexOf(i) + 1}` : word(i);
}
function groupsOf(routine, steps = routine?.exercises ?? [], nameOf = (s) => s.exerciseName) {
	const circuits = circuitsOf(routine);
	const placed = steps.map((step, index) => ({
		step,
		index
	}));
	const inSection = (section) => placed.filter(({ step }) => sectionOf(step) === section);
	const once = (section) => ({
		key: section,
		section,
		circuit: null,
		index: null,
		count: circuits.length,
		name: SECTION_NAMES[section],
		single: false,
		loose: false,
		last: false,
		rounds: 1,
		steps: inSection(section)
	});
	const lists = circuits.map((_, i) => inSection(MAIN).filter(({ step }) => circuitIndexOf(step, circuits) === i));
	const counts = lists.map((list) => list.length);
	const groups = circuits.map((circuit, i) => ({
		key: `circuit-${circuit.id ?? "only"}`,
		section: MAIN,
		circuit,
		index: i,
		count: circuits.length,
		name: circuitName(circuits, i, counts, lists[i][0] && nameOf(lists[i][0].step), isTimedRoutine(routine)),
		single: counts[i] === 1 && !circuit.name?.trim() && !circuit.boxed,
		loose: isLoose(circuit, counts[i], isTimedRoutine(routine)),
		last: i === circuits.length - 1,
		rounds: circuit.rounds,
		steps: lists[i]
	}));
	return [
		once(WARMUP),
		...groups,
		once(COOLDOWN)
	].filter((g) => g.steps.length > 0);
}
function restOf(seconds, untilReady) {
	if (untilReady) return {
		seconds: null,
		untilReady: true
	};
	return seconds > 0 ? {
		seconds,
		untilReady: false
	} : null;
}
var roundRestOf = (circuit) => restOf(circuit?.roundRestSeconds, circuit?.roundRestUntilReady);
var restAfterCircuit = (circuit) => restOf(circuit?.restAfterSeconds, circuit?.restAfterUntilReady);
function repeatsText(circuit, count) {
	if (circuit.rounds < 2) return "Plays once";
	if (count === 1) return `${circuit.rounds} sets`;
	return circuit.oneAtATime ? `${circuit.rounds} sets of each` : `${circuit.rounds} rounds`;
}
function roundsOf(routine) {
	const n = Math.floor(Number(routine?.rounds));
	return Number.isFinite(n) && n >= 1 ? Math.min(n, 10) : 1;
}
var isCircuit = ({ circuit, rounds, steps }) => !!circuit && (!!circuit.name?.trim() || rounds > 1 && steps.length > 1);
function roundsLabel(routine) {
	if (routine?.circuits?.length > 1) {
		const words = groupsOf(routine).filter(isCircuit).map((g) => isTimedRoutine(routine) ? "circuit" : loopWord(g.circuit, g.steps.length));
		return ["superset", "circuit"].map((word) => [words.filter((w) => w === word).length, word]).filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}${n === 1 ? "" : "s"}`).join(" · ") || null;
	}
	const [circuit] = circuitsOf(routine);
	return circuit.rounds > 1 ? repeatsText(circuit) : null;
}
function isTimedRoutine(routine) {
	return routine?.routineType === "timed" || routine?.timed === true;
}
new Set([
	"Air Bike",
	"Battle Rope Double Slam",
	"Battle Ropes",
	"Bike Ride",
	"Elliptical",
	"Jump Rope",
	"Rowing Machine",
	"Run",
	"SkiErg",
	"Stair Climber",
	"Stationary Bike",
	"Treadmill Run",
	"Treadmill Walk",
	"Walk"
].map((n) => n.toLowerCase()));
function countsDown(step) {
	return step?.stepMode === "countdown" && step.durationSeconds > 0;
}
function routineTotal(steps, routine) {
	let seconds = 0;
	let untimed = 0;
	let untilReady = false;
	const addRest = (rest, times) => {
		if (times < 1 || !rest) return;
		if (rest.untilReady) untilReady = true;
		else seconds += rest.seconds * times;
	};
	for (const group of groupsOf(routine ?? { routineType: "timed" }, steps ?? [])) {
		const { circuit, rounds } = group;
		const count = group.steps.length;
		group.steps.forEach(({ step }, i) => {
			if (countsDown(step)) seconds += step.durationSeconds * rounds;
			else untimed += rounds;
			if (i < count - 1) addRest(restOf(step.restAfterSeconds), circuit?.oneAtATime ? 1 : rounds);
		});
		addRest(roundRestOf(circuit), (rounds - 1) * (circuit?.oneAtATime ? count : 1));
		if (!group.last) addRest(restAfterCircuit(circuit), 1);
	}
	return {
		seconds,
		untimed,
		untilReady
	};
}
function routineTotalLines(steps, routine) {
	const { seconds, untimed, untilReady } = routineTotal(steps, routine);
	const parts = [];
	if (untimed > 0) parts.push(`plus ${plural(untimed, "untimed step", "untimed steps")}`);
	if (untilReady) parts.push(untimed > 0 ? "and rests until ready" : "plus rests until ready");
	return {
		main: seconds > 0 ? `About ${Math.max(1, Math.round(seconds / 60))} min` : null,
		sub: parts.join(" ") || null
	};
}
function plural(n, one, many) {
	return `${n} ${n === 1 ? one : many}`;
}
new Map(Object.entries({
	dumbbell: [
		"arnold press",
		"concentration curl",
		"hammer curl",
		"cross body hammer curl",
		"incline hammer curl",
		"single arm hammer curl",
		"preacher hammer curl",
		"zottman curl",
		"spider curl",
		"renegade row",
		"farmer s carry",
		"suitcase carry"
	],
	barbell: [
		"close grip bench press",
		"close grip incline bench press",
		"pendlay row",
		"romanian deadlift",
		"sumo deadlift",
		"deficit deadlift",
		"overhead squat",
		"zercher squat",
		"preacher curl",
		"box squat",
		"front rack carry"
	],
	machine: [
		"leg extension",
		"single leg leg extension",
		"lying leg curl",
		"seated leg curl",
		"seated calf raise",
		"chest supported row",
		"skierg",
		"stair climber"
	],
	cable: ["face pull", "pallof press"],
	kettlebell: ["turkish get up"],
	other: [
		"medicine ball slam",
		"wall ball",
		"exercise ball crunch",
		"exercise ball knee tuck",
		"exercise ball push up",
		"exercise ball wall squat",
		"plate pinch",
		"sandbag carry",
		"wrist roller",
		"battle ropes",
		"battle rope double slam",
		"jump rope",
		"rope climb",
		"ab wheel rollout"
	]
}).flatMap(([id, names]) => names.map((n) => [n, id])));
new Intl.Collator(void 0, {
	numeric: true,
	sensitivity: "base"
});
new Map([
	{
		code: "neck",
		name: "Neck",
		drawn: true,
		counted: true
	},
	{
		code: "traps",
		name: "Traps",
		drawn: true,
		counted: true
	},
	{
		code: "shoulders",
		name: "Shoulders",
		drawn: true,
		counted: true
	},
	{
		code: "rear_delts",
		name: "Rear delts",
		drawn: true,
		counted: true
	},
	{
		code: "chest",
		name: "Chest",
		drawn: true,
		counted: true
	},
	{
		code: "biceps",
		name: "Biceps",
		drawn: true,
		counted: true
	},
	{
		code: "triceps",
		name: "Triceps",
		drawn: true,
		counted: true
	},
	{
		code: "forearms",
		name: "Forearms",
		drawn: true,
		counted: true
	},
	{
		code: "upper_back",
		name: "Upper back",
		drawn: true,
		counted: true
	},
	{
		code: "lats",
		name: "Lats",
		drawn: true,
		counted: true
	},
	{
		code: "lower_back",
		name: "Lower back",
		drawn: true,
		counted: true
	},
	{
		code: "abs",
		name: "Abs",
		drawn: true,
		counted: true
	},
	{
		code: "obliques",
		name: "Obliques",
		drawn: true,
		counted: true
	},
	{
		code: "hip_flexors",
		name: "Hip flexors",
		drawn: true,
		counted: true
	},
	{
		code: "glutes",
		name: "Glutes",
		drawn: true,
		counted: true
	},
	{
		code: "abductors",
		name: "Abductors",
		drawn: true,
		counted: true
	},
	{
		code: "adductors",
		name: "Adductors",
		drawn: true,
		counted: true
	},
	{
		code: "quads",
		name: "Quads",
		drawn: true,
		counted: true
	},
	{
		code: "hamstrings",
		name: "Hamstrings",
		drawn: true,
		counted: true
	},
	{
		code: "calves",
		name: "Calves",
		drawn: true,
		counted: true
	},
	{
		code: "full_body",
		name: "Full body",
		drawn: false,
		counted: false
	},
	{
		code: "cardio",
		name: "Cardio",
		drawn: false,
		counted: false
	}
].map((m) => [m.code, m]));
// src/utils/routineCard.js
function exerciseCount(routine) {
	return new Set((routine?.exercises ?? []).map((s) => s.exerciseId)).size;
}
var unclocked = (routine) => ({
	...routine,
	timed: false
});
function exercisesText(n) {
	return n === 1 ? "1 exercise" : `${n} exercises`;
}
function routineMeta(routine) {
	const count = exercisesText(exerciseCount(routine));
	if (!isTimedRoutine(routine)) return keepNumbersWithWords([
		count,
		"Self-paced",
		roundsLabel(unclocked(routine))
	].filter(Boolean).join(" · "));
	return keepNumbersWithWords([
		routineTotalLines(routine.exercises, routine).main ?? "All until done",
		"Timed",
		count,
		roundsLabel(routine)
	].filter(Boolean).join(" · "));
}
function keepNumbersWithWords(text) {
	return text.replace(/(About|\d+) /g, "$1\xA0").replace(/rests until ready/g, "rests\xA0until\xA0ready");
}
new Intl.Collator(void 0, {
	sensitivity: "base",
	numeric: true
});
// share-preview/handler.js
var API_TIMEOUT_MS = 2500;
var LINK_PATH = /^\/r\/([A-Za-z0-9]{10})\/?$/;
function createHandler(site, { fetch = globalThis.fetch, log = () => {} } = {}) {
	return async function sharePreview(originalUrl) {
		const headers = {
			...site.headers,
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-cache",
			"X-Share-Preview": "on"
		};
		const code = codeFrom(originalUrl);
		let body = site.html;
		if (code) try {
			const shared = await readShared(site, code, fetch);
			if (shared) body = withPreview(site, code, shared);
		} catch (error) {
			log(`no preview for this link: ${error?.message ?? error}`);
		}
		return {
			status: 200,
			headers,
			body
		};
	};
}
function codeFrom(originalUrl) {
	try {
		return LINK_PATH.exec(new URL(originalUrl, "https://app.invalid").pathname)?.[1] ?? null;
	} catch {
		return null;
	}
}
async function readShared(site, code, fetch) {
	const response = await fetch(`${site.apiUrl}/api/shared/${code}/preview`, {
		headers: { Accept: "application/json" },
		signal: AbortSignal.timeout(API_TIMEOUT_MS)
	});
	return response.ok ? response.json() : null;
}
function withPreview(site, code, shared) {
	const { routine } = routineFromShared(shared);
	const title = routine.name.trim();
	if (!title) return site.html;
	const who = shared.sharedBy ? shared.creator ? `By ${shared.sharedBy}` : `Shared by ${shared.sharedBy}` : null;
	const description = [routineMeta(routine), who].filter(Boolean).join(" · ").replace(/\u00a0/g, " ");
	const tags = {
		"og:title": title,
		"og:description": description,
		"og:url": `${site.appOrigin}/r/${code}`,
		"og:image": `${site.apiUrl}/api/shared/${code}/preview.jpg?${pictureFacts(routine)}&v=${pictureVersion(shared)}`
	};
	let html = site.html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)} · Huddle</title>`);
	for (const [property, content] of Object.entries(tags)) html = html.replace(new RegExp(`<meta property="${property}" content="[^"]*"`), () => `<meta property="${property}" content="${escapeHtml(content)}"`);
	return html.replace("</head>", () => [
		`<meta property="og:site_name" content="Huddle" />`,
		`<meta property="og:image:alt" content="${escapeHtml(`The exercises in ${title}`)}" />`,
		`<meta name="twitter:card" content="summary_large_image" />`,
		`<meta name="description" content="${escapeHtml(description)}" />`,
		`</head>`
	].join("\n    "));
}
function pictureFacts(routine) {
	const facts = new URLSearchParams({ exercises: exerciseCount(routine) });
	if (isTimedRoutine(routine)) {
		const { seconds } = routineTotal(routine.exercises, routine);
		if (seconds > 0) facts.set("min", Math.max(1, Math.round(seconds / 60)));
		if (roundsOf(routine) > 1) facts.set("rounds", roundsOf(routine));
	}
	return facts;
}
function pictureVersion(shared) {
	let hash = 5381;
	for (const char of (shared.exercises ?? []).map((step) => step.imageKey ?? "").join(",")) hash = (hash * 33 ^ char.charCodeAt(0)) >>> 0;
	return hash.toString(36);
}
function escapeHtml(text) {
	return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
// share-preview/index.js
var site = JSON.parse((0, node_fs.readFileSync)((0, node_path.join)(__dirname, "site.json"), "utf8"));
async function share_preview_default(context, req) {
	context.res = await createHandler(site, { log: (message) => context.log(message) })(req.headers["x-ms-original-url"] ?? req.url);
}
module.exports = share_preview_default;
