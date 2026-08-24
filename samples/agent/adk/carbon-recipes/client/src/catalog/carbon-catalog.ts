/**
 * Carbon A2UI catalog — for MessageProcessor only.
 *
 * This file builds a minimal `Catalog` for `MessageProcessor` to match
 * incoming `createSurface.catalogId` messages and manage surface state.
 * It does NOT drive rendering — rendering is done by `renderCarbonSurface`
 * in `../components/carbon-element.ts` which reads the JSON directly.
 *
 * Adding or removing Carbon components only requires regenerating
 * `carbon_catalog.json` via `node tools/generate-carbon-catalog.mjs`.
 * This file never needs to change.
 */

import {z} from 'zod';
import {Catalog} from '@a2ui/web_core/v0_9';
import type {ComponentApi} from '@a2ui/web_core/v0_9';
import catalogJson from '../../../catalog/carbon_catalog.json';

export const CARBON_CATALOG_ID: string = (catalogJson as any).catalogId;

/** Passthrough schema — accepts all props from the A2UI JSON without validation errors. */
const passthroughSchema = z.object({}).passthrough();

const components: ComponentApi[] = Object.keys(
  (catalogJson as any).components as Record<string, unknown>,
).map(name => ({name, schema: passthroughSchema}));

export const carbonCatalog = new Catalog<ComponentApi>(
  CARBON_CATALOG_ID,
  components,
  [],
);
