/**
 * Create the mixed-media carousel renderer and own its Carousel instances.
 * @param {string} classPrefix
 * @param {Record<string, import('@shelamkoff/rector-model/shared/localeTypes.js').LocaleValue>} locale
 * @param {import('../../carouselTypes.js').CarouselRendererConfig} [config]
 * @returns {import('@shelamkoff/rector-model/renderer/runtimeTypes.js').BlockRendererDefinition<import('@shelamkoff/rector-model/shared/blockDataTypes.js').CarouselBlock>}
 */
export function createCarouselRenderer(classPrefix: string, locale: Record<string, import("@shelamkoff/rector-model/shared/localeTypes.js").LocaleValue>, config?: import("../../carouselTypes.js").CarouselRendererConfig): import("@shelamkoff/rector-model/renderer/runtimeTypes.js").BlockRendererDefinition<import("@shelamkoff/rector-model/shared/blockDataTypes.js").CarouselBlock>;
