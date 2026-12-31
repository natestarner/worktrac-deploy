let node_fs = require("node:fs");
let node_path = require("node:path");
// src/utils/planTargets.js
var setsOf = (t) => t.targetSets ?? [];
var hasReps = (t) => t.targetReps != null || setsOf(t).some((set) => set.targetReps != null);
var NONE = {
	targetWeight: null,
	targetReps: null,
	targetRepsMax: null,
	targetUnit: null,
	targetSets: null,
	targetSetCount: null
};
/** One target with the plan's sets and reps where it has no reps. Null when the plan adds nothing to it. */
function overPlan(own, plan) {
	if (!plan || hasReps(own)) return null;
	const reps = plan.sets ?? [];
	const count = own.targetSetCount ?? plan.setCount ?? null;
	if (reps.length === 0 && count === (own.targetSetCount ?? null)) return null;
	const setAt = (i) => {
		const { targetWeight = null, targetUnit = null } = setsOf(own)[Math.min(i, setsOf(own).length - 1)] ?? own;
		const planned = reps[Math.min(i, reps.length - 1)];
		return {
			targetWeight,
			targetUnit,
			targetReps: planned?.reps ?? null,
			targetRepsMax: planned?.repsMax ?? null
		};
	};
	const differing = Math.max(setsOf(own).length, reps.length);
	return {
		...setAt(0),
		targetSets: differing > 1 ? Array.from({ length: differing }, (_, i) => setAt(i)) : null,
		targetSetCount: count
	};
}
/** A step as the routine has it, with what the person aims for there: their own target, else the plan's. */
function withPlan(step) {
	const target = step?.plan ? overPlan(step.ownTarget === false ? NONE : step, step.plan) : null;
	return target ? {
		...step,
		...target,
		ownTarget: true,
		planTarget: true
	} : step;
}
// src/utils/stepAlternatives.js
var same = (a, b) => a != null && b != null && String(a) === String(b);
var isHold = (exercise) => exercise?.trackingType === "duration";
/** The step as the routine has it, whatever this person does there. */
var writtenStep = (step) => step?.written ?? step;
var asInstead = ({ exerciseId, exerciseName, trackingType }) => ({
	exerciseId,
	exerciseName,
	trackingType: trackingType ?? null
});
/**
* The tip for an exercise done at a step: its own, where the routine gives it one, else the step's. "Hands on the
* floor" is wrong under an incline push-up. A step's tip can be its sets and reps, so it stays where there is no other.
*/
function noteFor(step, exerciseId) {
	return (step?.alternatives?.find((a) => same(a.exerciseId, exerciseId)))?.note?.trim() || step?.note || null;
}
/** The step as its person does it, with their target for that exercise, or the plan's (utils/planTargets.js). */
function stepAsDone(step, today = null) {
	const written = writtenStep(step);
	const aimed = withPlan(written);
	const instead = today ?? written?.chosen;
	if (!instead || same(instead.exerciseId, written.exerciseId)) return aimed === written ? written : {
		...aimed,
		written
	};
	return {
		...aimed,
		...asInstead(instead),
		...targetInstead(aimed, instead),
		insteadOf: {
			exerciseId: written.exerciseId,
			exerciseName: written.exerciseName
		},
		note: noteFor(written, instead.exerciseId),
		written
	};
}
function targetInstead(aimed, instead) {
	const theirs = aimed.alternativeTargets?.find((t) => same(t.exerciseId, instead.exerciseId));
	const repsCarry = isHold(aimed) === isHold(instead);
	if (theirs) {
		const { targetWeight = null, targetReps = null, targetRepsMax, targetUnit = null, targetSets = null, targetSetCount = null } = theirs;
		const own = {
			targetWeight,
			targetReps,
			targetRepsMax,
			targetUnit,
			targetSets,
			targetSetCount
		};
		const planned = repsCarry ? overPlan(own, aimed.plan) : null;
		return {
			...planned ?? own,
			ownTarget: true,
			planTarget: planned != null
		};
	}
	return carriedTarget(aimed, repsCarry);
}
function carriedTarget({ targetReps, targetRepsMax, targetSets, targetSetCount }, repsCarry) {
	const repsOnly = (t) => ({
		targetWeight: null,
		targetUnit: null,
		targetReps: t.targetReps ?? null,
		targetRepsMax: t.targetRepsMax
	});
	return {
		...repsOnly(repsCarry ? {
			targetReps,
			targetRepsMax
		} : {}),
		targetSets: repsCarry ? targetSets?.map(repsOnly) ?? null : null,
		targetSetCount: targetSetCount ?? null
	};
}
// src/components/routines/sharedRoutine.js
function routineFromShared(shared) {
	const exerciseById = /* @__PURE__ */ new Map();
	const keyOf = ({ exerciseName, imageKey, trackingType, primaryMuscles, countsTowardMuscles, distanceStyle, loadType }) => {
		const key = `shared:${trackingType ?? ""}:${exerciseName}`;
		const held = exerciseById.get(key);
		if (!held || !held.primaryMuscles && primaryMuscles) exerciseById.set(key, {
			id: key,
			name: exerciseName,
			imageKey: imageKey ?? null,
			trackingType,
			primaryMuscles,
			countsTowardMuscles,
			distanceStyle,
			loadType
		});
		return key;
	};
	const exercises = (shared?.exercises ?? []).map((step, i) => {
		const key = keyOf(step);
		return stepAsDone({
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
			})),
			plan: step.plan ?? null
		});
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
			cover: shared?.cover ?? null,
			exercises
		},
		exerciseById
	};
}
// src/utils/programPlan.js
function weeksIn(program) {
	return program.workouts.reduce((most, w) => Math.max(most, w.week), 0);
}
// src/utils/exerciseLoad.js
var LOAD_BODYWEIGHT = "bodyweight";
function isBodyweightLoad(loadType) {
	return loadType === LOAD_BODYWEIGHT;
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
var loopWord = (count, sets = false) => count === 2 && !sets ? "superset" : "circuit";
var LoopWord = (count, sets) => loopWord(count, sets) === "superset" ? "Superset" : "Circuit";
var SUPERSET_OR_CIRCUIT = "Superset/circuit";
function circuitName(circuits, i, counts, only, timed = true) {
	const { name, boxed } = circuits[i];
	if (name?.trim()) return name.trim();
	const loose = (n) => isLoose(circuits[n], counts[n], timed);
	if (loose(i)) return timed && circuits.length > 1 && counts[i] === 1 ? only ?? null : null;
	if (counts[i] < 2) return boxed ? SUPERSET_OR_CIRCUIT : only ?? null;
	const word = (n) => LoopWord(counts[n], circuits[n].oneAtATime);
	const same = circuits.map((_, n) => n).filter((n) => !loose(n) && counts[n] > 1 && word(n) === word(i));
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
		const words = groupsOf(routine).filter(isCircuit).map((g) => loopWord(g.steps.length, g.circuit.oneAtATime));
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
// src/utils/programWords.js
function count(n, one, many = `${one}s`) {
	return `${n} ${n === 1 ? one : many}`;
}
// src/utils/exerciseEquipment.js
var EQUIPMENT = [
	{
		id: "barbell",
		name: "Barbell"
	},
	{
		id: "dumbbell",
		name: "Dumbbell"
	},
	{
		id: "kettlebell",
		name: "Kettlebell"
	},
	{
		id: "cable",
		name: "Cable"
	},
	{
		id: "machine",
		name: "Machine"
	},
	{
		id: "band",
		name: "Band"
	},
	{
		id: "bodyweight",
		name: "Bodyweight"
	},
	{
		id: "other",
		name: "Other"
	}
];
var RULES = [
	["machine", /\b(machine|smith|leg press|hack squat|pec deck|treadmill|elliptical|stationary bike|air bike|rowing|rower|sled)\b/],
	["cable", /\b(cable|pulldown|pushdown|crossover)\b/],
	["kettlebell", /\b(kettlebell|kb)\b/],
	["dumbbell", /\b(dumbbell|dumbbells|db)\b/],
	["barbell", /\b(barbell|ez bar|ez|trap bar|t bar|landmine|straight bar)\b/],
	["band", /\b(band|banded|bands)\b/]
];
var NAMED_BY_WORDS = new Map(Object.entries({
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
function words(name) {
	return (name || "").toLowerCase().split(/[^a-z]+/).filter(Boolean).join(" ");
}
function exerciseEquipment(exercise) {
	const text = words(exercise?.name);
	const named = NAMED_BY_WORDS.get(text);
	if (named) return named;
	for (const [id, test] of RULES) if (test.test(text)) return id;
	if (isBodyweightLoad(exercise?.loadType) || exercise?.trackingType === "duration") return "bodyweight";
	return "other";
}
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
function routineEquipment(routine, exerciseById) {
	const ids = new Set((routine?.exercises ?? []).map((s) => exerciseEquipment(exerciseById?.get(s.exerciseId) ?? { name: s.exerciseName })));
	if (ids.size === 0) return null;
	const named = EQUIPMENT.filter((e) => ids.has(e.id) && e.id !== "bodyweight" && e.id !== "other");
	if (named.length > 0) return named.map((e) => e.name).join(", ");
	return ids.has("other") ? null : "No equipment";
}
// src/components/programs/sharedProgram.js
function programFromShared(shared) {
	const exerciseById = /* @__PURE__ */ new Map();
	const routines = shared.routines.map((r, id) => {
		const own = routineFromShared(r);
		own.exerciseById.forEach((exercise, key) => {
			if (!exerciseById.get(key)?.primaryMuscles) exerciseById.set(key, exercise);
		});
		return {
			...own.routine,
			id
		};
	});
	return {
		program: {
			id: null,
			name: shared.name,
			note: shared.note,
			cover: shared.cover ?? null,
			timesAround: shared.timesAround,
			workouts: shared.workouts.map((w, id) => ({
				id,
				week: w.week,
				routineId: w.routine,
				name: routines[w.routine].name,
				plan: w.plan?.map(({ step, ...plan }) => ({
					stepId: routines[w.routine].exercises[step]?.id,
					...plan
				}))
			})),
			weeks: shared.weekNames,
			mine: null
		},
		routines,
		exerciseById
	};
}
function programFacts({ program, routines, exerciseById }, { short = false } = {}) {
	const weeks = weeksIn(program);
	const perWeek = Array.from({ length: weeks }, (_, i) => program.workouts.filter((w) => w.week === i + 1).length);
	const size = !perWeek.every((n) => n === perWeek[0]) ? count(program.workouts.length * program.timesAround, "workout") : short ? `${perWeek[0]} a week` : `${count(perWeek[0], "workout")} a week`;
	return {
		lead: keepNumbersWithWords(count(weeks * program.timesAround, "week")),
		rest: [size, lengthOf(routines)].filter(Boolean).map(keepNumbersWithWords),
		equipment: routineEquipment({ exercises: routines.flatMap((r) => r.exercises) }, exerciseById)
	};
}
function lengthOf(routines) {
	const minutes = routines.map((r) => isTimedRoutine(r) ? Math.round(routineTotal(r.exercises, r).seconds / 60) : 0);
	const [least, most] = [Math.min(...minutes), Math.max(...minutes)];
	if (least < 1) return null;
	if (most - least > 5) return `${least}\u00a0to\u00a0${most} min`;
	const inOrder = [...minutes].sort((a, b) => a - b);
	return `About ${inOrder[Math.floor(inOrder.length / 2)]} min`;
}
// share-preview/handler.js
var API_TIMEOUT_MS = 2500;
var LINK_PATH = /^\/([rp])\/([A-Za-z0-9]{10})\/?$/;
function createHandler(site, { fetch = globalThis.fetch, log = () => {} } = {}) {
	return async function sharePreview(originalUrl) {
		const headers = {
			...site.headers,
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-cache",
			"X-Share-Preview": "on"
		};
		const link = linkFrom(originalUrl);
		let body = site.html;
		if (link) try {
			const shared = await readShared(site, link, fetch);
			if (shared) body = withPreview(site, link, shared);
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
function linkFrom(originalUrl) {
	try {
		const [path, kind, code] = LINK_PATH.exec(new URL(originalUrl, "https://app.invalid").pathname) ?? [];
		if (!path) return null;
		const program = kind === "p";
		return {
			path: `/${kind}/${code}`,
			api: `/api/${program ? "shared-programs" : "shared"}/${code}`,
			program
		};
	} catch {
		return null;
	}
}
async function readShared(site, link, fetch) {
	const response = await fetch(`${site.apiUrl}${link.api}/preview`, {
		headers: { Accept: "application/json" },
		signal: AbortSignal.timeout(API_TIMEOUT_MS)
	});
	return response.ok ? response.json() : null;
}
function withPreview(site, link, shared) {
	const { line, picture } = link.program ? programPreview(shared) : routinePreview(shared);
	const title = shared.name.trim();
	if (!title) return site.html;
	const description = [line, shared.sharedBy ? shared.creator ? `By ${shared.sharedBy}` : `Shared by ${shared.sharedBy}` : null].filter(Boolean).join(" · ").replace(/\u00a0/g, " ");
	const tags = {
		"og:title": title,
		"og:description": description,
		"og:url": `${site.appOrigin}${link.path}`,
		"og:image": `${site.apiUrl}${link.api}/preview.jpg?${picture}`
	};
	let html = site.html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)} · Huddle</title>`);
	for (const [property, content] of Object.entries(tags)) html = html.replace(new RegExp(`<meta property="${property}" content="[^"]*"`), () => `<meta property="${property}" content="${escapeHtml(content)}"`);
	return html.replace("</head>", () => [
		`<meta property="og:site_name" content="Huddle" />`,
		`<meta property="og:image:alt" content="${escapeHtml(`The ${link.program ? "workouts" : "exercises"} in ${title}`)}" />`,
		`<meta name="twitter:card" content="summary_large_image" />`,
		`<meta name="description" content="${escapeHtml(description)}" />`,
		`</head>`
	].join("\n    "));
}
function routinePreview(shared) {
	const { routine } = routineFromShared(shared);
	const picture = pictureFacts(routine);
	picture.set("v", pictureVersion(shared.exercises));
	return {
		line: routineMeta(routine),
		picture
	};
}
function programPreview(shared) {
	const facts = programFacts(programFromShared(shared));
	const steps = shared.routines.flatMap((routine) => routine.exercises ?? []);
	return {
		line: [facts.lead, ...facts.rest].join(" · "),
		picture: new URLSearchParams({ v: pictureVersion(steps) })
	};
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
function pictureVersion(steps) {
	let hash = 5381;
	for (const char of (steps ?? []).map((step) => step.imageKey ?? "").join(",")) hash = (hash * 33 ^ char.charCodeAt(0)) >>> 0;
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
