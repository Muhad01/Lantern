import "server-only";
import type { ObjectId } from "mongodb";
import { collections } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { clearDerived } from "./pipeline";

/**
 * Removes a file and everything derived from it (pages, chunks, thumbnails, converted PDF).
 * Without `force`, a file already used in a conversation is kept (returns false).
 */
export async function deleteFile(userId: ObjectId, id: ObjectId, force: boolean): Promise<boolean> {
  const { files, fileData, activities, fileTexts } = await collections();
  const file = await files.findOne({ _id: id, userId });
  if (!file) throw new HttpError(404, "File not found.");
  if (!force && (await activities.findOne({ userId, fileIds: id }, { projection: { _id: 1 } }))) return false;
  await clearDerived(id);
  await fileData.delete(file.gridId).catch(() => {});
  await fileTexts.deleteOne({ _id: id });
  await files.deleteOne({ _id: id });
  return true;
}
