import { pencil } from './pencil';
import { poster } from './poster';
import type { Skin, SkinId } from './skin';

export const SKINS: Readonly<Record<SkinId, Skin>> = { poster, pencil };
export { SKIN_IDS, TILE, type Skin, type SkinId } from './skin';
