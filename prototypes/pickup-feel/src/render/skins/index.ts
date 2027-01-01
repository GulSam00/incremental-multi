import { pencil } from './pencil';
import { pixel } from './pixel';
import { poster } from './poster';
import type { Skin, SkinId } from './skin';

export const SKINS: Readonly<Record<SkinId, Skin>> = { poster, pencil, pixel };
export { SKIN_IDS, TILE, type Skin, type SkinId } from './skin';
