/** Safe ways to give and take roles. Use these, never `member.roles.add` or `remove`. */
export {
  changeRoles,
  findRole,
  publicRoleProblem,
  requireFree,
  requirePublicRole,
  requireRole,
  roleProblem,
} from './gate.js';
