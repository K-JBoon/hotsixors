import assert from "node:assert/strict";
import test from "node:test";
import {
  allowed,
  applyOp,
  createHistory,
  emptyBoard,
  nextHost,
  validOp,
} from "../site/static/lost-in-the-nexus/nexus-board-state.js";

const place = { t: "place", id: "m1", unit: "HeroRaynor", team: 0, x: 10, y: 20, r: 0 };
const stroke = { t: "stroke", id: "s1", kind: "pen", color: "#e6474c", width: 0.6, points: [[0, 0], [5, 5]] };

function replay(ops) {
  return ops.reduce((state, op) => applyOp(state, op).state, emptyBoard());
}

test("every op is undone by its inverse", () => {
  const start = replay([place, stroke]);
  for (const op of [
    { t: "move", id: "m1", x: 30, y: 40 },
    { t: "turn", id: "m1", r: 1.5 },
    { t: "remove", id: "m1" },
    { t: "erase", id: "s1" },
    { t: "place", id: "m2", unit: "HeroDemonHunter", team: 1, x: 1, y: 2, r: 3 },
    { t: "clear" },
  ]) {
    const { state, inverse } = applyOp(start, op);
    assert.notDeepEqual(state, start, op.t);
    assert.deepEqual(applyOp(state, inverse).state, start, op.t);
  }
});

test("ops on missing minis and strokes change nothing", () => {
  const board = emptyBoard();
  for (const op of [{ t: "move", id: "x", x: 1, y: 1 }, { t: "remove", id: "x" }, { t: "erase", id: "x" }]) {
    const { state, inverse } = applyOp(board, op);
    assert.equal(state, board);
    assert.equal(inverse, null);
  }
});

test("changing the map empties the board and cannot be undone", () => {
  const { state, inverse } = applyOp(replay([place, stroke]), { t: "map", slug: "cursed-hollow" });
  assert.deepEqual(state.minis, {});
  assert.deepEqual(state.strokes, {});
  assert.equal(state.map, "cursed-hollow");
  assert.equal(inverse, null);
});

test("grant adds and removes an editor once", () => {
  let state = applyOp(emptyBoard(), { t: "grant", peerId: "p2", edit: true }).state;
  state = applyOp(state, { t: "grant", peerId: "p2", edit: true }).state;
  assert.deepEqual(state.editors, ["p2"]);
  state = applyOp(state, { t: "grant", peerId: "p2", edit: false }).state;
  assert.deepEqual(state.editors, []);
});

test("undo pops only the author's own latest op", () => {
  const history = createHistory();
  history.push("a", { t: "remove", id: "m1" });
  history.push("b", { t: "erase", id: "s1" });
  history.push("a", { t: "move", id: "m1", x: 0, y: 0 });
  assert.deepEqual(history.pop("a"), { t: "move", id: "m1", x: 0, y: 0 });
  assert.deepEqual(history.pop("a"), { t: "remove", id: "m1" });
  assert.equal(history.pop("a"), null);
  assert.deepEqual(history.pop("b"), { t: "erase", id: "s1" });
});

test("only the host changes maps, clears and grants; editors draw", () => {
  const state = applyOp(emptyBoard(), { t: "grant", peerId: "ed", edit: true }).state;
  assert.equal(allowed(state, stroke, "ed", "host"), true);
  assert.equal(allowed(state, stroke, "viewer", "host"), false);
  assert.equal(allowed(state, { t: "clear" }, "ed", "host"), false);
  assert.equal(allowed(state, { t: "map", slug: "x" }, "host", "host"), true);
  assert.equal(allowed(state, { t: "grant", peerId: "viewer", edit: true }, "ed", "host"), false);
});

test("malformed ops are rejected", () => {
  assert.equal(validOp(place), true);
  assert.equal(validOp(stroke), true);
  assert.equal(validOp({ ...place, x: Number.NaN }), false);
  assert.equal(validOp({ ...place, team: 2 }), false);
  assert.equal(validOp({ ...stroke, points: [[0, 0]] }), false);
  assert.equal(validOp({ ...stroke, color: "red" }), false);
  assert.equal(validOp({ t: "explode" }), false);
  assert.equal(validOp(null), false);
});

test("the earliest remaining joiner takes over as host", () => {
  const players = [{ peerId: "h" }, { peerId: "b" }, { peerId: "c" }];
  assert.equal(nextHost(players, "h"), "b");
  assert.equal(nextHost(players, "b"), "h");
});
