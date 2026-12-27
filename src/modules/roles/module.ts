/** Safe ways to make, give and take roles. Use these, never `guild.roles` or `member.roles`. */
export {
  changeRoles,
  findRole,
  publicRoleProblem,
  requireFree,
  requirePublicRole,
  requireRole,
  roleProblem,
} from './gate.js';
export {
  createPublicRole,
  deletePublicRole,
  MAX_GUILD_ROLES,
  placeBelowBot,
  rolesLeft,
} from './public-roles.js';
