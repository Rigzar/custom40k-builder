/**
 * Folders for a player's saved armies. A folder is only a name written on the list: it exists while a list carries it, so there is nothing to create
 * or to clean up. Moving a list is not a change to the army - it keeps its date, and a list locked in an event can still be moved.
 */
export const FOLDER_MAX = 40;

/** The name to store, null for "no folder", undefined for something that is not a name. */
export function cleanFolder(value) {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  return value.replace(/\s+/g, ' ').trim().slice(0, FOLDER_MAX).trim() || null;
}

/** "orks" joins the folder "Orks" instead of opening a second one. */
async function spelling(sql, userId, folder) {
  if (folder === null) return null;
  const same = await sql`SELECT folder FROM rosters WHERE user_id = ${userId} AND LOWER(folder) = LOWER(${folder}) LIMIT 1`;
  return same.rows[0]?.folder ?? folder;
}

export async function moveToFolder(sql, userId, rosterId, folder) {
  const name = await spelling(sql, userId, folder);
  await sql`UPDATE rosters SET folder = ${name} WHERE id = ${rosterId} AND user_id = ${userId}`;
  return name;
}

/** Every list of the folder goes along; null takes them all out of it. A rename onto another folder joins the two. */
export async function renameFolder(sql, userId, from, to) {
  const name = to !== null && to.toLowerCase() === from.toLowerCase() ? to : await spelling(sql, userId, to);
  const moved = await sql`UPDATE rosters SET folder = ${name} WHERE user_id = ${userId} AND folder = ${from} RETURNING id`;
  return { folder: name, moved: moved.rows.length };
}
