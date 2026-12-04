import { createEditorialHandler } from '../../server/editorial.js';
export default createEditorialHandler(process.env);
export const config = { path: '/api/editorial/*' };
