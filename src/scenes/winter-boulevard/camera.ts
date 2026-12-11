/** Painter's camera solved from the painting (see index.ts). */
const DEG = Math.PI / 180;
export const FOV = 40;
export const HORIZON = 0.335;
export const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;
export const TAN_V = Math.tan((FOV * DEG) / 2);
export const PITCH_RAD = PITCH * DEG;
