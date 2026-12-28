import type { TemplateSemanticManifest } from "../../semantic/template-manifest";
import { baseManifest, itemHeaderRowPart } from "../../semantic/shared-parts";

export const euSemanticManifest = baseManifest("eu", [itemHeaderRowPart]) satisfies TemplateSemanticManifest;
