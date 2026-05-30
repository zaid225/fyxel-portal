// Shipped-tool dispatcher registry (phase-5 TOOL-* iterations).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// A `tool_id` → lazy-loaded React component map. The generic per-tool
// route (`/tools/:category/:slug` → `pages/tools/[category]/[slug]/index.tsx`)
// consults this registry FIRST. If the looked-up `tool.id` has a shipped
// page component registered, that component renders. Otherwise the route
// falls through to the existing Runner placeholder (T-69) which advertises
// the "Runner UI coming in a future release" copy.
//
// Why this pattern (not per-tool App.tsx routes)
// ─────────────────────────────────────────────────────────────────────────
//   - Adding a `<Route path="/tools/text/case-converter" ... />` to
//     App.tsx for every one of the 148 P0+P1 client-side tools would
//     bloat the App.tsx switch + the initial bundle (every lazy() is its
//     own chunk anchor) + couple the route table to inventory changes.
//   - A flat registry keyed by inventory `tool_id` lets each TOOL-*
//     iteration touch exactly TWO files (the new page + this registry)
//     and ZERO routing code.
//   - The dispatcher lazy-imports the component on first navigation, so
//     bundles for unshipped tools never load and the catalog placeholder
//     stays cheap.
//
// Registry shape contract
// ─────────────────────────────────────────────────────────────────────────
// Every shipped page MUST default-export a React component that accepts
// `{ category: PublicCategory; tool: PublicTool }` props. The dispatcher
// supplies those from the catalog query — pages must not re-fetch the
// catalog (and the smoke test verifies the prop shape).

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Common prop shape every shipped tool page accepts. */
export interface ShippedToolPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

type ShippedToolPage = LazyExoticComponent<ComponentType<ShippedToolPageProps>>;

/**
 * Map of inventory `tool_id` → lazy-loaded page component. Adding a new
 * shipped tool means appending one line here + creating the per-tool
 * page file. The dispatcher in `[category]/[slug]/index.tsx` looks the
 * tool up by `tool.id` and renders the matching component (or falls
 * through to the placeholder when there's no entry).
 */
export const SHIPPED_TOOL_PAGES: Readonly<Record<string, ShippedToolPage>> = Object.freeze({
  'text.case_converter': lazy(
    () => import('@/pages/tools/text/case-converter/CaseConverterPage'),
  ),
  'text.word_counter': lazy(
    () => import('@/pages/tools/text/word-counter/WordCounterPage'),
  ),
  'text.character_counter': lazy(
    () => import('@/pages/tools/text/character-counter/CharacterCounterPage'),
  ),
  'text.find_replace': lazy(
    () => import('@/pages/tools/text/find-replace/FindReplacePage'),
  ),
  'text.text_diff': lazy(
    () => import('@/pages/tools/text/text-diff/TextDiffPage'),
  ),
  'text.text_to_slug': lazy(
    () => import('@/pages/tools/text/text-to-slug/TextToSlugPage'),
  ),
  'text.lorem_ipsum': lazy(
    () => import('@/pages/tools/text/lorem-ipsum/LoremIpsumPage'),
  ),
  'text.markdown_to_html': lazy(
    () => import('@/pages/tools/text/markdown-to-html/MarkdownToHtmlPage'),
  ),
  'json_data.json_format': lazy(
    () => import('@/pages/tools/json-data/json-format/JsonFormatPage'),
  ),
  'json_data.json_minify': lazy(
    () => import('@/pages/tools/json-data/json-minify/JsonMinifyPage'),
  ),
  'json_data.json_validate': lazy(
    () => import('@/pages/tools/json-data/json-validate/JsonValidatePage'),
  ),
  'json_data.json_to_csv': lazy(
    () => import('@/pages/tools/json-data/json-to-csv/JsonToCsvPage'),
  ),
  'json_data.json_to_yaml': lazy(
    () => import('@/pages/tools/json-data/json-to-yaml/JsonToYamlPage'),
  ),
  'json_data.yaml_to_json': lazy(
    () => import('@/pages/tools/json-data/yaml-to-json/YamlToJsonPage'),
  ),
  'json_data.csv_to_json': lazy(
    () => import('@/pages/tools/json-data/csv-to-json/CsvToJsonPage'),
  ),
  'encoding_security.base64_encode': lazy(
    () => import('@/pages/tools/encoding-security/base64-encode/Base64EncodePage'),
  ),
  'encoding_security.base64_decode': lazy(
    () => import('@/pages/tools/encoding-security/base64-decode/Base64DecodePage'),
  ),
  'encoding_security.url_encode': lazy(
    () => import('@/pages/tools/encoding-security/url-encode/UrlEncodePage'),
  ),
  'encoding_security.url_decode': lazy(
    () => import('@/pages/tools/encoding-security/url-decode/UrlDecodePage'),
  ),
  'encoding_security.jwt_decode': lazy(
    () => import('@/pages/tools/encoding-security/jwt-decode/JwtDecodePage'),
  ),
  'encoding_security.html_entities_encode': lazy(
    () =>
      import(
        '@/pages/tools/encoding-security/html-entities-encode/HtmlEntitiesEncodePage'
      ),
  ),
  'encoding_security.html_entities_decode': lazy(
    () =>
      import(
        '@/pages/tools/encoding-security/html-entities-decode/HtmlEntitiesDecodePage'
      ),
  ),
  'encoding_security.uuid_v4_generator': lazy(
    () =>
      import(
        '@/pages/tools/encoding-security/uuid-v4-generator/UuidV4GeneratorPage'
      ),
  ),
  'encoding_security.md5_hash': lazy(
    () => import('@/pages/tools/encoding-security/md5-hash/Md5HashPage'),
  ),
  'encoding_security.sha1_hash': lazy(
    () => import('@/pages/tools/encoding-security/sha1-hash/Sha1HashPage'),
  ),
  'encoding_security.sha256_hash': lazy(
    () => import('@/pages/tools/encoding-security/sha256-hash/Sha256HashPage'),
  ),
  'encoding_security.sha512_hash': lazy(
    () => import('@/pages/tools/encoding-security/sha512-hash/Sha512HashPage'),
  ),
  'encoding_security.password_generator': lazy(
    () =>
      import(
        '@/pages/tools/encoding-security/password-generator/PasswordGeneratorPage'
      ),
  ),
  'code.html_beautify': lazy(
    () => import('@/pages/tools/code/html-beautify/HtmlBeautifyPage'),
  ),
  'code.css_beautify': lazy(
    () => import('@/pages/tools/code/css-beautify/CssBeautifyPage'),
  ),
  'code.sql_format': lazy(
    () => import('@/pages/tools/code/sql-format/SqlFormatPage'),
  ),
  'code.regex_tester': lazy(
    () => import('@/pages/tools/code/regex-tester/RegexTesterPage'),
  ),
  'code.js_beautify': lazy(
    () => import('@/pages/tools/code/js-beautify/JsBeautifyPage'),
  ),
  'color.color_converter': lazy(
    () => import('@/pages/tools/color/color-converter/ColorConverterPage'),
  ),
  'color.contrast_checker': lazy(
    () => import('@/pages/tools/color/contrast-checker/ContrastCheckerPage'),
  ),
  'css.gradient_generator': lazy(
    () => import('@/pages/tools/css/gradient-generator/GradientGeneratorPage'),
  ),
  'css.box_shadow_generator': lazy(
    () => import('@/pages/tools/css/box-shadow-generator/BoxShadowGeneratorPage'),
  ),
  'code.yaml_formatter': lazy(
    () => import('@/pages/tools/code/yaml-formatter/YamlFormatterPage'),
  ),
  'svg.svg_to_png': lazy(
    () => import('@/pages/tools/svg/svg-to-png/SvgToPngPage'),
  ),
  'svg.svg_optimize': lazy(
    () => import('@/pages/tools/svg/svg-optimize/SvgOptimizePage'),
  ),
  'generators.qr_code_generator': lazy(
    () =>
      import('@/pages/tools/generators/qr-code-generator/QrCodeGeneratorPage'),
  ),
  'text.text_reverser': lazy(
    () => import('@/pages/tools/text/text-reverser/TextReverserPage'),
  ),
  'text.text_repeater': lazy(
    () => import('@/pages/tools/text/text-repeater/TextRepeaterPage'),
  ),
  'text.reverse_lines': lazy(
    () => import('@/pages/tools/text/reverse-lines/ReverseLinesPage'),
  ),
  'text.remove_empty_lines': lazy(
    () => import('@/pages/tools/text/remove-empty-lines/RemoveEmptyLinesPage'),
  ),
  'text.whitespace_remover': lazy(
    () => import('@/pages/tools/text/whitespace-remover/WhitespaceRemoverPage'),
  ),
  'text.sort_lines': lazy(
    () => import('@/pages/tools/text/sort-lines/SortLinesPage'),
  ),
  'text.add_line_numbers': lazy(
    () => import('@/pages/tools/text/add-line-numbers/AddLineNumbersPage'),
  ),
  'text.text_splitter': lazy(
    () => import('@/pages/tools/text/text-splitter/TextSplitterPage'),
  ),
  'text.prefix_suffix_lines': lazy(
    () => import('@/pages/tools/text/prefix-suffix-lines/PrefixSuffixLinesPage'),
  ),
  'text.text_to_binary': lazy(
    () => import('@/pages/tools/text/text-to-binary/TextToBinaryPage'),
  ),
  'text.morse_encode': lazy(
    () => import('@/pages/tools/text/morse-encode/MorseEncodePage'),
  ),
  'text.random_word_generator': lazy(
    () => import('@/pages/tools/text/random-word-generator/RandomWordGeneratorPage'),
  ),
  'text.comma_separator': lazy(
    () => import('@/pages/tools/text/comma-separator/CommaSeparatorPage'),
  ),
  'text.string_length': lazy(
    () => import('@/pages/tools/text/string-length/StringLengthPage'),
  ),
  'text.tab_to_space': lazy(
    () => import('@/pages/tools/text/tab-to-space/TabToSpacePage'),
  ),
  'text.dedupe_lines': lazy(
    () => import('@/pages/tools/text/dedupe-lines/DedupeLinesPage'),
  ),
  'text.html_to_markdown': lazy(
    () => import('@/pages/tools/text/html-to-markdown/HtmlToMarkdownPage'),
  ),
  'text.ascii_art_generator': lazy(
    () => import('@/pages/tools/text/ascii-art-generator/AsciiArtGeneratorPage'),
  ),
  'code.html_minify': lazy(
    () => import('@/pages/tools/code/html-minify/HtmlMinifyPage'),
  ),
  'code.css_minify': lazy(
    () => import('@/pages/tools/code/css-minify/CssMinifyPage'),
  ),
  'code.sql_minify': lazy(
    () => import('@/pages/tools/code/sql-minify/SqlMinifyPage'),
  ),
  'code.chmod_calculator': lazy(
    () => import('@/pages/tools/code/chmod-calculator/ChmodCalculatorPage'),
  ),
  'text.accent_remover': lazy(
    () => import('@/pages/tools/text/accent-remover/AccentRemoverPage'),
  ),
  'text.punctuation_remover': lazy(
    () => import('@/pages/tools/text/punctuation-remover/PunctuationRemoverPage'),
  ),
  'text.bionic_reading': lazy(
    () => import('@/pages/tools/text/bionic-reading/BionicReadingPage'),
  ),
  'text.word_frequency_counter': lazy(
    () => import('@/pages/tools/text/word-frequency-counter/WordFrequencyCounterPage'),
  ),
  'text.number_to_words_english': lazy(
    () => import('@/pages/tools/text/number-to-words-english/NumberToWordsEnglishPage'),
  ),
  'text.word_to_number': lazy(
    () => import('@/pages/tools/text/word-to-number/WordToNumberPage'),
  ),
  'json_data.json_sort': lazy(
    () => import('@/pages/tools/json-data/json-sort/JsonSortPage'),
  ),
  'json_data.json_flatten': lazy(
    () => import('@/pages/tools/json-data/json-flatten/JsonFlattenPage'),
  ),
  'json_data.json_stringify': lazy(
    () => import('@/pages/tools/json-data/json-stringify/JsonStringifyPage'),
  ),
  'json_data.json_repair': lazy(
    () => import('@/pages/tools/json-data/json-repair/JsonRepairPage'),
  ),
  'json_data.jsonc_to_json': lazy(
    () => import('@/pages/tools/json-data/jsonc-to-json/JsoncToJsonPage'),
  ),
  'json_data.csv_format': lazy(
    () => import('@/pages/tools/json-data/csv-format/CsvFormatPage'),
  ),
  'json_data.tsv_to_csv': lazy(
    () => import('@/pages/tools/json-data/tsv-to-csv/TsvToCsvPage'),
  ),
  'json_data.tsv_to_json': lazy(
    () => import('@/pages/tools/json-data/tsv-to-json/TsvToJsonPage'),
  ),
  'code.http_status_reference': lazy(
    () =>
      import('@/pages/tools/code/http-status-reference/HttpStatusReferencePage'),
  ),
  'code.http_method_reference': lazy(
    () =>
      import('@/pages/tools/code/http-method-reference/HttpMethodReferencePage'),
  ),
  'code.json_to_typescript': lazy(
    () => import('@/pages/tools/code/json-to-typescript/JsonToTypeScriptPage'),
  ),
  'code.json_to_zod': lazy(
    () => import('@/pages/tools/code/json-to-zod/JsonToZodPage'),
  ),
  'code.markdown_preview': lazy(
    () => import('@/pages/tools/code/markdown-preview/MarkdownPreviewPage'),
  ),
  'code.code_diff': lazy(
    () => import('@/pages/tools/code/code-diff/CodeDiffPage'),
  ),
  'code.regex_to_english': lazy(
    () => import('@/pages/tools/code/regex-to-english/RegexToEnglishPage'),
  ),
  'code.gitignore_generator': lazy(
    () => import('@/pages/tools/code/gitignore-generator/GitignoreGeneratorPage'),
  ),
  'code.markdown_formatter': lazy(
    () => import('@/pages/tools/code/markdown-formatter/MarkdownFormatterPage'),
  ),
  'code.html_to_jsx': lazy(
    () => import('@/pages/tools/code/html-to-jsx/HtmlToJsxPage'),
  ),
  'code.jsx_to_html': lazy(
    () => import('@/pages/tools/code/jsx-to-html/JsxToHtmlPage'),
  ),
  'code.css_to_tailwind': lazy(
    () => import('@/pages/tools/code/css-to-tailwind/CssToTailwindPage'),
  ),
  'code.curl_converter': lazy(
    () => import('@/pages/tools/code/curl-converter/CurlConverterPage'),
  ),
  'code.cron_generator': lazy(
    () => import('@/pages/tools/code/cron-generator/CronGeneratorPage'),
  ),
  'code.html_validate': lazy(
    () => import('@/pages/tools/code/html-validate/HtmlValidatePage'),
  ),
  'code.docker_run_to_compose': lazy(
    () =>
      import(
        '@/pages/tools/code/docker-run-to-compose/DockerRunToComposePage'
      ),
  ),
  'code.js_minify': lazy(
    () => import('@/pages/tools/code/js-minify/JsMinifyPage'),
  ),
  'code.code_to_image': lazy(
    () => import('@/pages/tools/code/code-to-image/CodeToImagePage'),
  ),
  'json_data.csv_validate': lazy(
    () => import('@/pages/tools/json-data/csv-validate/CsvValidatePage'),
  ),
  'encoding_security.hex_encode': lazy(
    () => import('@/pages/tools/encoding-security/hex-encode/HexEncodePage'),
  ),
  'encoding_security.hex_decode': lazy(
    () => import('@/pages/tools/encoding-security/hex-decode/HexDecodePage'),
  ),
  'encoding_security.ascii_to_hex': lazy(
    () => import('@/pages/tools/encoding-security/ascii-to-hex/AsciiToHexPage'),
  ),
  'encoding_security.morse_decode': lazy(
    () => import('@/pages/tools/encoding-security/morse-decode/MorseDecodePage'),
  ),
  'encoding_security.rot13_cipher': lazy(
    () => import('@/pages/tools/encoding-security/rot13-cipher/Rot13CipherPage'),
  ),
  'encoding_security.caesar_cipher': lazy(
    () => import('@/pages/tools/encoding-security/caesar-cipher/CaesarCipherPage'),
  ),
  'color.hex_to_rgb': lazy(
    () => import('@/pages/tools/color/hex-to-rgb/HexToRgbPage'),
  ),
  'color.rgb_to_hex': lazy(
    () => import('@/pages/tools/color/rgb-to-hex/RgbToHexPage'),
  ),
  'color.hex_to_hsl': lazy(
    () => import('@/pages/tools/color/hex-to-hsl/HexToHslPage'),
  ),
  'color.hsl_to_hex': lazy(
    () => import('@/pages/tools/color/hsl-to-hex/HslToHexPage'),
  ),
  'color.color_palette': lazy(
    () => import('@/pages/tools/color/color-palette/ColorPalettePage'),
  ),
  'color.color_shade_generator': lazy(
    () => import('@/pages/tools/color/color-shade-generator/ColorShadeGeneratorPage'),
  ),
  'color.color_mixer': lazy(
    () => import('@/pages/tools/color/color-mixer/ColorMixerPage'),
  ),
  'color.color_blindness_sim': lazy(
    () => import('@/pages/tools/color/color-blindness-sim/ColorBlindnessSimPage'),
  ),
  'color.random_color': lazy(
    () => import('@/pages/tools/color/random-color/RandomColorPage'),
  ),
  'color.color_picker': lazy(
    () => import('@/pages/tools/color/color-picker/ColorPickerPage'),
  ),
  'color.tailwind_color_picker': lazy(
    () =>
      import(
        '@/pages/tools/color/tailwind-color-picker/TailwindColorPickerPage'
      ),
  ),
  'color.font_pair_finder': lazy(
    () => import('@/pages/tools/color/font-pair-finder/FontPairFinderPage'),
  ),
  'json_data.json_diff': lazy(
    () => import('@/pages/tools/json-data/json-diff/JsonDiffPage'),
  ),
  'json_data.json_tree_view': lazy(
    () => import('@/pages/tools/json-data/json-tree-view/JsonTreeViewPage'),
  ),
  'css.border_radius_playground': lazy(
    () => import('@/pages/tools/css/border-radius-playground/BorderRadiusPlaygroundPage'),
  ),
  'css.triangle_generator': lazy(
    () => import('@/pages/tools/css/triangle-generator/TriangleGeneratorPage'),
  ),
  'css.glassmorphism': lazy(
    () => import('@/pages/tools/css/glassmorphism/GlassmorphismPage'),
  ),
  'css.pattern_generator': lazy(
    () => import('@/pages/tools/css/pattern-generator/PatternGeneratorPage'),
  ),
  'css.glitch_generator': lazy(
    () => import('@/pages/tools/css/glitch-generator/GlitchGeneratorPage'),
  ),
  'css.checkbox_generator': lazy(
    () => import('@/pages/tools/css/checkbox-generator/CheckboxGeneratorPage'),
  ),
});

/**
 * Return the shipped page component for an inventory `tool_id`, or
 * `undefined` when the tool is not yet shipped (caller should render the
 * existing placeholder).
 */
export function getShippedToolPage(toolId: string): ShippedToolPage | undefined {
  return SHIPPED_TOOL_PAGES[toolId];
}

/** Total count — used by smoke tests + debug surfaces. */
export const SHIPPED_TOOL_COUNT = Object.keys(SHIPPED_TOOL_PAGES).length;
