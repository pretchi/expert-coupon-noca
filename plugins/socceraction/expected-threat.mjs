// Expert Coupon optional xT adapter, inspired by the SoccerAction Expected Threat framework.
// This is an independent JavaScript implementation; it does not bundle SoccerAction or its dependencies.
// Input must be genuine, source-verified event data. xT values are descriptive action values, not match predictions.

const GRID_X = 16;
const GRID_Y = 12;
const FIELD_LENGTH = 105;
const FIELD_WIDTH = 68;
const VALID_TYPES = new Set(["shot", "pass", "cross", "carry", "dribble"]);

const finite = value => typeof value === "number" && Number.isFinite(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const cell = (x, y) => {
  const ix = clamp(Math.floor(x / FIELD_LENGTH * GRID_X), 0, GRID_X - 1);
  const iy = clamp(Math.floor(y / FIELD_WIDTH * GRID_Y), 0, GRID_Y - 1);
  return (GRID_Y - 1 - iy) * GRID_X + ix;
};
const validCoordinate = (value, max) => finite(value) && value >= 0 && value <= max;
const isMove = action => ["pass", "cross", "carry", "dribble"].includes(action.type);

function validateDataset(dataset, options = {}) {
  const minActions = options.minActions ?? 100;
  const minShots = options.minShots ?? 10;
  if (!dataset || !Array.isArray(dataset.actions)) {
    throw new TypeError("Un tableau d'actions événementielles est requis.");
  }
  if (!/^https?:\/\//i.test(String(dataset.source_url || "")) ||
      !Number.isFinite(Date.parse(dataset.verified_at || ""))) {
    throw new Error("Source URL et date de vérification obligatoires.");
  }
  const actions = dataset.actions.filter(action =>
    action && VALID_TYPES.has(action.type) &&
    validCoordinate(action.x, FIELD_LENGTH) &&
    validCoordinate(action.y, FIELD_WIDTH) &&
    (action.type === "shot" ||
      (validCoordinate(action.end_x, FIELD_LENGTH) && validCoordinate(action.end_y, FIELD_WIDTH))) &&
    (action.success === true || action.success === false || action.result === "goal")
  );
  const shots = actions.filter(action => action.type === "shot");
  if (actions.length < minActions || shots.length < minShots) {
    throw new Error(`Échantillon insuffisant : ${actions.length} actions valides et ${shots.length} tirs; minimum ${minActions}/${minShots}.`);
  }
  return { actions, shots };
}

export function fitExpectedThreat(dataset, options = {}) {
  const { actions, shots } = validateDataset(dataset, options);
  const size = GRID_X * GRID_Y;
  const shotCount = new Float64Array(size);
  const goalCount = new Float64Array(size);
  const moveCount = new Float64Array(size);
  const transitionCount = Array.from({ length: size }, () => new Float64Array(size));
  const startCount = new Float64Array(size);

  for (const action of actions) {
    const start = cell(action.x, action.y);
    if (action.type === "shot") {
      shotCount[start]++;
      if (action.result === "goal" || action.goal === true) goalCount[start]++;
    } else if (isMove(action)) {
      moveCount[start]++;
      if (action.success === true) {
        transitionCount[start][cell(action.end_x, action.end_y)]++;
        startCount[start]++;
      }
    }
  }

  const pScore = new Float64Array(size);
  const pShot = new Float64Array(size);
  const pMove = new Float64Array(size);
  const transitions = Array.from({ length: size }, () => new Float64Array(size));
  for (let i = 0; i < size; i++) {
    pScore[i] = shotCount[i] ? goalCount[i] / shotCount[i] : 0;
    const total = shotCount[i] + moveCount[i];
    pShot[i] = total ? shotCount[i] / total : 0;
    pMove[i] = total ? moveCount[i] / total : 0;
    if (startCount[i]) {
      for (let j = 0; j < size; j++) transitions[i][j] = transitionCount[i][j] / startCount[i];
    }
  }

  const eps = options.eps ?? 1e-6;
  let values = new Float64Array(size);
  let iterations = 0;
  for (; iterations < 500; iterations++) {
    const next = new Float64Array(size);
    let maxDelta = 0;
    for (let i = 0; i < size; i++) {
      let continuation = 0;
      for (let j = 0; j < size; j++) continuation += transitions[i][j] * values[j];
      next[i] = pScore[i] * pShot[i] + pMove[i] * continuation;
      maxDelta = Math.max(maxDelta, Math.abs(next[i] - values[i]));
    }
    values = next;
    if (maxDelta <= eps) break;
  }

  return Object.freeze({
    model: "socceraction-inspired-xt-v1",
    grid: { x: GRID_X, y: GRID_Y, field_length: FIELD_LENGTH, field_width: FIELD_WIDTH },
    values: Array.from({ length: GRID_Y }, (_, y) =>
      Array.from({ length: GRID_X }, (_, x) => Number(values[y * GRID_X + x].toFixed(8)))),
    training: {
      valid_actions: actions.length,
      shots: shots.length,
      successful_moves: actions.filter(action => isMove(action) && action.success === true).length,
      source_url: dataset.source_url,
      verified_at: dataset.verified_at,
      iterations: iterations + 1
    }
  });
}

export function rateExpectedThreat(model, action) {
  if (!model || model.model !== "socceraction-inspired-xt-v1" ||
      !Array.isArray(model.values) || !action || !isMove(action) ||
      action.success !== true ||
      !validCoordinate(action.x, FIELD_LENGTH) ||
      !validCoordinate(action.y, FIELD_WIDTH) ||
      !validCoordinate(action.end_x, FIELD_LENGTH) ||
      !validCoordinate(action.end_y, FIELD_WIDTH)) return null;
  const start = cell(action.x, action.y);
  const end = cell(action.end_x, action.end_y);
  const startValue = model.values[Math.floor(start / GRID_X)]?.[start % GRID_X];
  const endValue = model.values[Math.floor(end / GRID_X)]?.[end % GRID_X];
  if (!finite(startValue) || !finite(endValue)) return null;
  return Number((endValue - startValue).toFixed(8));
}
