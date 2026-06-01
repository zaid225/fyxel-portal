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
  'svg.svg_blob_generator': lazy(
    () => import('@/pages/tools/svg/svg-blob-generator/SvgBlobGeneratorPage'),
  ),
  'svg.svg_pattern_generator': lazy(
    () => import('@/pages/tools/svg/svg-pattern-generator/SvgPatternGeneratorPage'),
  ),
  'svg.svg_sprite_generator': lazy(
    () => import('@/pages/tools/svg/svg-sprite-generator/SvgSpriteGeneratorPage'),
  ),
  'svg.svg_to_jsx': lazy(
    () => import('@/pages/tools/svg/svg-to-jsx/SvgToJsxPage'),
  ),
  'svg.svg_view': lazy(
    () => import('@/pages/tools/svg/svg-view/SvgViewPage'),
  ),
  'svg.svg_path_simplify': lazy(
    () => import('@/pages/tools/svg/svg-path-simplify/SvgPathSimplifyPage'),
  ),
  'encoding_security.hmac_generator': lazy(
    () => import('@/pages/tools/encoding-security/hmac-generator/HmacGeneratorPage'),
  ),
  'encoding_security.ulid_generator': lazy(
    () => import('@/pages/tools/encoding-security/ulid-generator/UlidGeneratorPage'),
  ),
  'encoding_security.password_strength_checker': lazy(
    () => import('@/pages/tools/encoding-security/password-strength-checker/PasswordStrengthCheckerPage'),
  ),
  'encoding_security.binary_to_text': lazy(
    () => import('@/pages/tools/encoding-security/binary-to-text/BinaryToTextPage'),
  ),
  'encoding_security.aes_encrypt': lazy(
    () => import('@/pages/tools/encoding-security/aes-encrypt/AesEncryptPage'),
  ),
  'encoding_security.aes_decrypt': lazy(
    () => import('@/pages/tools/encoding-security/aes-decrypt/AesDecryptPage'),
  ),
  'encoding_security.otp_generator': lazy(
    () => import('@/pages/tools/encoding-security/otp-generator/OtpGeneratorPage'),
  ),
  'generators.random_color_utility': lazy(
    () => import('@/pages/tools/generators/random-color-utility/RandomColorUtilityPage'),
  ),
  'generators.wifi_qr_generator': lazy(
    () => import('@/pages/tools/generators/wifi-qr-generator/WifiQrGeneratorPage'),
  ),
  'generators.random_number': lazy(
    () => import('@/pages/tools/generators/random-number/RandomNumberPage'),
  ),
  'code.json_to_go': lazy(
    () => import('@/pages/tools/code/json-to-go/JsonToGoPage'),
  ),
  'code.json_to_python': lazy(
    () => import('@/pages/tools/code/json-to-python/JsonToPythonPage'),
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
  'css.loader_generator': lazy(
    () => import('@/pages/tools/css/loader-generator/LoaderGeneratorPage'),
  ),
  'css.switch_generator': lazy(
    () => import('@/pages/tools/css/switch-generator/SwitchGeneratorPage'),
  ),
  'css.flexbox_generator': lazy(
    () => import('@/pages/tools/css/flexbox-generator/FlexboxGeneratorPage'),
  ),
  'css.grid_generator': lazy(
    () => import('@/pages/tools/css/grid-generator/GridGeneratorPage'),
  ),
  'css.clippath_generator': lazy(
    () => import('@/pages/tools/css/clippath-generator/ClippathGeneratorPage'),
  ),
  'css.cubic_bezier': lazy(
    () => import('@/pages/tools/css/cubic-bezier/CubicBezierPage'),
  ),
  'generators.list_randomizer': lazy(
    () => import('@/pages/tools/generators/list-randomizer/ListRandomizerPage'),
  ),
  'generators.lorem_picsum': lazy(
    () => import('@/pages/tools/generators/lorem-picsum/LoremPicsumPage'),
  ),
  'generators.markdown_table_generator': lazy(
    () =>
      import(
        '@/pages/tools/generators/markdown-table-generator/MarkdownTableGeneratorPage'
      ),
  ),
  'json_data.json_schema_generator': lazy(
    () =>
      import(
        '@/pages/tools/json-data/json-schema-generator/JsonSchemaGeneratorPage'
      ),
  ),
  // XML/TOML/JSONPath/JSON-Schema — wired via fast-xml-parser, smol-toml, jsonpath-plus, ajv.
  'json_data.json_to_xml': lazy(
    () => import('@/pages/tools/json-data/json-to-xml/JsonToXmlPage'),
  ),
  'json_data.xml_to_json': lazy(
    () => import('@/pages/tools/json-data/xml-to-json/XmlToJsonPage'),
  ),
  'json_data.xml_format': lazy(
    () => import('@/pages/tools/json-data/xml-format/XmlFormatPage'),
  ),
  'json_data.xml_to_csv': lazy(
    () => import('@/pages/tools/json-data/xml-to-csv/XmlToCsvPage'),
  ),
  'json_data.toml_to_json': lazy(
    () => import('@/pages/tools/json-data/toml-to-json/TomlToJsonPage'),
  ),
  'json_data.json_to_toml': lazy(
    () => import('@/pages/tools/json-data/json-to-toml/JsonToTomlPage'),
  ),
  'json_data.jsonpath_tester': lazy(
    () => import('@/pages/tools/json-data/jsonpath-tester/JsonpathTesterPage'),
  ),
  'json_data.json_schema_validate': lazy(
    () => import('@/pages/tools/json-data/json-schema-validate/JsonSchemaValidatePage'),
  ),
  // Image canvas — 11 client-side tools via image-canvas-runner.
  'image.image_to_base64': lazy(
    () => import('@/pages/tools/image/image-to-base64/ImageToBase64Page'),
  ),
  'image.base64_to_image': lazy(
    () => import('@/pages/tools/image/base64-to-image/Base64ToImagePage'),
  ),
  'image.image_resize': lazy(
    () => import('@/pages/tools/image/image-resize/ImageResizePage'),
  ),
  'image.image_crop': lazy(
    () => import('@/pages/tools/image/image-crop/ImageCropPage'),
  ),
  'image.image_rotate': lazy(
    () => import('@/pages/tools/image/image-rotate/ImageRotatePage'),
  ),
  'image.image_flip': lazy(
    () => import('@/pages/tools/image/image-flip/ImageFlipPage'),
  ),
  'image.image_color_picker': lazy(
    () => import('@/pages/tools/image/image-color-picker/ImageColorPickerPage'),
  ),
  'image.image_dominant_color': lazy(
    () => import('@/pages/tools/image/image-dominant-color/ImageDominantColorPage'),
  ),
  'image.image_palette': lazy(
    () => import('@/pages/tools/image/image-palette/ImagePalettePage'),
  ),
  'image.image_watermark_add': lazy(
    () => import('@/pages/tools/image/image-watermark-add/ImageWatermarkAddPage'),
  ),
  'image.favicon_generator': lazy(
    () => import('@/pages/tools/image/favicon-generator/FaviconGeneratorPage'),
  ),
  // PDF + image_to_pdf + svg_to_pdf — pdf-lib batch.
  'pdf.merger': lazy(() => import('@/pages/tools/pdf/merger/PdfMergerPage')),
  'pdf.splitter': lazy(() => import('@/pages/tools/pdf/splitter/PdfSplitterPage')),
  'pdf.rotate': lazy(() => import('@/pages/tools/pdf/rotate/PdfRotatePage')),
  'pdf.page_extract': lazy(() => import('@/pages/tools/pdf/page-extract/PdfPageExtractPage')),
  'pdf.watermark': lazy(() => import('@/pages/tools/pdf/watermark/PdfWatermarkPage')),
  'image.image_to_pdf': lazy(() => import('@/pages/tools/image/image-to-pdf/ImageToPdfPage')),
  'svg.svg_to_pdf': lazy(() => import('@/pages/tools/svg/svg-to-pdf/SvgToPdfPage')),
  'json_data.json_size_analyzer': lazy(
    () =>
      import('@/pages/tools/json-data/json-size-analyzer/JsonSizeAnalyzerPage'),
  ),
  'json_data.json_search': lazy(
    () => import('@/pages/tools/json-data/json-search/JsonSearchPage'),
  ),
  'json_data.json_table_viewer': lazy(
    () =>
      import('@/pages/tools/json-data/json-table-viewer/JsonTableViewerPage'),
  ),
  'code.xpath_tester': lazy(
    () => import('@/pages/tools/code/xpath-tester/XpathTesterPage'),
  ),
  'encoding_security.bcrypt_hash': lazy(
    () =>
      import('@/pages/tools/encoding-security/bcrypt-hash/BcryptHashPage'),
  ),
  'encoding_security.uuid_v5_generator': lazy(
    () =>
      import(
        '@/pages/tools/encoding-security/uuid-v5-generator/UuidV5GeneratorPage'
      ),
  ),
  'encoding_security.bip39_passphrase': lazy(
    () =>
      import(
        '@/pages/tools/encoding-security/bip39-passphrase/Bip39PassphrasePage'
      ),
  ),
  // Math — full pure-JS batch, math-runner (2026-05-31).
  'math.length_converter': lazy(
    () => import('@/pages/tools/math/length-converter/LengthConverterPage'),
  ),
  'math.weight_converter': lazy(
    () => import('@/pages/tools/math/weight-converter/WeightConverterPage'),
  ),
  'math.temperature_converter': lazy(
    () => import('@/pages/tools/math/temperature-converter/TemperatureConverterPage'),
  ),
  'math.volume_converter': lazy(
    () => import('@/pages/tools/math/volume-converter/VolumeConverterPage'),
  ),
  'math.area_converter': lazy(
    () => import('@/pages/tools/math/area-converter/AreaConverterPage'),
  ),
  'math.speed_converter': lazy(
    () => import('@/pages/tools/math/speed-converter/SpeedConverterPage'),
  ),
  'math.data_size_converter': lazy(
    () => import('@/pages/tools/math/data-size-converter/DataSizeConverterPage'),
  ),
  'math.number_base_converter': lazy(
    () => import('@/pages/tools/math/number-base-converter/NumberBaseConverterPage'),
  ),
  'math.percentage_calculator': lazy(
    () => import('@/pages/tools/math/percentage-calculator/PercentageCalculatorPage'),
  ),
  'math.roman_numeral_converter': lazy(
    () => import('@/pages/tools/math/roman-numeral-converter/RomanNumeralConverterPage'),
  ),
  'math.scientific_notation': lazy(
    () => import('@/pages/tools/math/scientific-notation/ScientificNotationPage'),
  ),
  'math.tip_calculator': lazy(
    () => import('@/pages/tools/math/tip-calculator/TipCalculatorPage'),
  ),
  'math.bmi_calculator': lazy(
    () => import('@/pages/tools/math/bmi-calculator/BmiCalculatorPage'),
  ),
  'math.compound_interest_calculator': lazy(
    () => import('@/pages/tools/math/compound-interest-calculator/CompoundInterestCalculatorPage'),
  ),
  'math.loan_calculator': lazy(
    () => import('@/pages/tools/math/loan-calculator/LoanCalculatorPage'),
  ),
  'math.discount_calculator': lazy(
    () => import('@/pages/tools/math/discount-calculator/DiscountCalculatorPage'),
  ),
  'math.prime_checker': lazy(
    () => import('@/pages/tools/math/prime-checker/PrimeCheckerPage'),
  ),
  'math.fibonacci_sequence': lazy(
    () => import('@/pages/tools/math/fibonacci-sequence/FibonacciSequencePage'),
  ),
  'math.radians_degrees_converter': lazy(
    () =>
      import(
        '@/pages/tools/math/radians-degrees-converter/RadiansDegreesConverterPage'
      ),
  ),
  // Time & date — 9 tools via time-date-runner + UI-only widgets.
  'time_date.unix_timestamp_converter': lazy(
    () => import('@/pages/tools/time-date/unix-timestamp-converter/UnixTimestampConverterPage'),
  ),
  'time_date.timezone_converter': lazy(
    () => import('@/pages/tools/time-date/timezone-converter/TimezoneConverterPage'),
  ),
  'time_date.date_difference': lazy(
    () => import('@/pages/tools/time-date/date-difference/DateDifferencePage'),
  ),
  'time_date.iso_date_formatter': lazy(
    () => import('@/pages/tools/time-date/iso-date-formatter/IsoDateFormatterPage'),
  ),
  'time_date.age_calculator': lazy(
    () => import('@/pages/tools/time-date/age-calculator/AgeCalculatorPage'),
  ),
  'time_date.cron_explain': lazy(
    () => import('@/pages/tools/time-date/cron-explain/CronExplainPage'),
  ),
  'time_date.stopwatch': lazy(
    () => import('@/pages/tools/time-date/stopwatch/StopwatchPage'),
  ),
  'time_date.countdown_timer': lazy(
    () => import('@/pages/tools/time-date/countdown-timer/CountdownTimerPage'),
  ),
  'time_date.world_time_clock': lazy(
    () => import('@/pages/tools/time-date/world-time-clock/WorldTimeClockPage'),
  ),
  // Networking — 6 pure-JS tools via networking-runner.
  'networking.url_parser': lazy(
    () => import('@/pages/tools/networking/url-parser/UrlParserPage'),
  ),
  'networking.url_builder': lazy(
    () => import('@/pages/tools/networking/url-builder/UrlBuilderPage'),
  ),
  'networking.query_string_parser': lazy(
    () => import('@/pages/tools/networking/query-string-parser/QueryStringParserPage'),
  ),
  'networking.url_extractor': lazy(
    () => import('@/pages/tools/networking/url-extractor/UrlExtractorPage'),
  ),
  'networking.subnet_calculator': lazy(
    () => import('@/pages/tools/networking/subnet-calculator/SubnetCalculatorPage'),
  ),
  'networking.ipv4_to_ipv6': lazy(
    () => import('@/pages/tools/networking/ipv4-to-ipv6/Ipv4ToIpv6Page'),
  ),
  // Networking RDAP/DoH — 3 fetch-based tools.
  'networking.dns_lookup': lazy(
    () => import('@/pages/tools/networking/dns-lookup/DnsLookupPage'),
  ),
  'networking.whois_lookup': lazy(
    () => import('@/pages/tools/networking/whois-lookup/WhoisLookupPage'),
  ),
  'networking.ip_lookup': lazy(
    () => import('@/pages/tools/networking/ip-lookup/IpLookupPage'),
  ),
  // Social media — 6 pure-JS tools via social-media-runner.
  'social_media.twitter_character_counter': lazy(
    () => import('@/pages/tools/social-media/twitter-character-counter/TwitterCharacterCounterPage'),
  ),
  'social_media.instagram_bio_counter': lazy(
    () => import('@/pages/tools/social-media/instagram-bio-counter/InstagramBioCounterPage'),
  ),
  'social_media.tweet_threading_helper': lazy(
    () => import('@/pages/tools/social-media/tweet-threading-helper/TweetThreadingHelperPage'),
  ),
  'social_media.linkedin_unicode_formatter': lazy(
    () => import('@/pages/tools/social-media/linkedin-unicode-formatter/LinkedinUnicodeFormatterPage'),
  ),
  'social_media.tweet_generator': lazy(
    () => import('@/pages/tools/social-media/tweet-generator/TweetGeneratorPage'),
  ),
  'social_media.whatsapp_chat_generator': lazy(
    () => import('@/pages/tools/social-media/whatsapp-chat-generator/WhatsappChatGeneratorPage'),
  ),
  // Social media canvas / fetch tools.
  'social_media.youtube_thumbnail_grabber': lazy(
    () => import('@/pages/tools/social-media/youtube-thumbnail-grabber/YoutubeThumbnailGrabberPage'),
  ),
  'social_media.social_image_resizer': lazy(
    () => import('@/pages/tools/social-media/social-image-resizer/SocialImageResizerPage'),
  ),
  'social_media.instagram_post_generator': lazy(
    () => import('@/pages/tools/social-media/instagram-post-generator/InstagramPostGeneratorPage'),
  ),
  'social_media.instagram_story_generator': lazy(
    () => import('@/pages/tools/social-media/instagram-story-generator/InstagramStoryGeneratorPage'),
  ),
  'social_media.og_multi_platform_preview': lazy(
    () => import('@/pages/tools/social-media/og-multi-platform-preview/OgMultiPlatformPreviewPage'),
  ),
  // Generators — barcode (jsbarcode).
  'generators.barcode_generator': lazy(
    () => import('@/pages/tools/generators/barcode-generator/BarcodeGeneratorPage'),
  ),
  // File conversion mirrors of yaml/json/toml.
  'file_conversion.yaml_to_json': lazy(
    () => import('@/pages/tools/file-conversion/yaml-to-json/YamlToJsonPage'),
  ),
  'file_conversion.json_to_yaml': lazy(
    () => import('@/pages/tools/file-conversion/json-to-yaml/JsonToYamlPage'),
  ),
  'file_conversion.toml_to_json': lazy(
    () => import('@/pages/tools/file-conversion/toml-to-json/TomlToJsonPage'),
  ),
  // India — 3 validator tools via india-runner.
  'india.pan_validator': lazy(
    () => import('@/pages/tools/india/pan-validator/PanValidatorPage'),
  ),
  'india.aadhaar_format_validator': lazy(
    () => import('@/pages/tools/india/aadhaar-format-validator/AadhaarFormatValidatorPage'),
  ),
  'india.gst_validator': lazy(
    () => import('@/pages/tools/india/gst-validator/GstValidatorPage'),
  ),
  // India lookups — public APIs (ifsc.razorpay.com + postalpincode.in).
  'india.ifsc_lookup': lazy(
    () => import('@/pages/tools/india/ifsc-lookup/IfscLookupPage'),
  ),
  'india.pin_code_lookup': lazy(
    () => import('@/pages/tools/india/pin-code-lookup/PinCodeLookupPage'),
  ),
  // File conversion — text → PDF batch.
  'file_conversion.txt_to_pdf': lazy(
    () => import('@/pages/tools/file-conversion/txt-to-pdf/TxtToPdfPage'),
  ),
  'file_conversion.markdown_to_pdf': lazy(
    () => import('@/pages/tools/file-conversion/markdown-to-pdf/MarkdownToPdfPage'),
  ),
  // Image — compress / convert / exif (canvas + exifreader).
  'image.image_compress': lazy(
    () => import('@/pages/tools/image/image-compress/ImageCompressPage'),
  ),
  'image.image_convert': lazy(
    () => import('@/pages/tools/image/image-convert/ImageConvertPage'),
  ),
  'image.exif_viewer': lazy(
    () => import('@/pages/tools/image/exif-viewer/ExifViewerPage'),
  ),
  'image.heic_to_jpg': lazy(
    () => import('@/pages/tools/image/heic-to-jpg/HeicToJpgPage'),
  ),
  // PDF — pdfjs-dist + pdf-lib batch.
  'pdf.to_text': lazy(
    () => import('@/pages/tools/pdf/to-text/PdfToTextPage'),
  ),
  'pdf.to_images': lazy(
    () => import('@/pages/tools/pdf/to-images/PdfToImagesPage'),
  ),
  'pdf.compress': lazy(
    () => import('@/pages/tools/pdf/compress/PdfCompressPage'),
  ),
  // File conversion — XLSX (SheetJS) + ICO (custom codec).
  'file_conversion.xlsx_to_csv': lazy(
    () => import('@/pages/tools/file-conversion/xlsx-to-csv/XlsxToCsvPage'),
  ),
  'file_conversion.csv_to_xlsx': lazy(
    () => import('@/pages/tools/file-conversion/csv-to-xlsx/CsvToXlsxPage'),
  ),
  'file_conversion.ico_to_png': lazy(
    () => import('@/pages/tools/file-conversion/ico-to-png/IcoToPngPage'),
  ),
  'file_conversion.png_to_ico': lazy(
    () => import('@/pages/tools/file-conversion/png-to-ico/PngToIcoPage'),
  ),
  // AI — 9 LLM-backed tools via ai-runner (FE→backend proxy) + 2 local handlers.
  'ai.text_summarizer': lazy(
    () => import('@/pages/tools/ai/text-summarizer/TextSummarizerPage'),
  ),
  'ai.text_rewriter': lazy(
    () => import('@/pages/tools/ai/text-rewriter/TextRewriterPage'),
  ),
  'ai.code_explainer': lazy(
    () => import('@/pages/tools/ai/code-explainer/CodeExplainerPage'),
  ),
  'ai.regex_generator': lazy(
    () => import('@/pages/tools/ai/regex-generator/RegexGeneratorPage'),
  ),
  'ai.translator': lazy(() => import('@/pages/tools/ai/translator/TranslatorPage')),
  'ai.essay_writer': lazy(
    () => import('@/pages/tools/ai/essay-writer/EssayWriterPage'),
  ),
  'ai.paraphrasing_tool': lazy(
    () => import('@/pages/tools/ai/paraphrasing-tool/ParaphrasingToolPage'),
  ),
  'ai.script_writer': lazy(
    () => import('@/pages/tools/ai/script-writer/ScriptWriterPage'),
  ),
  'ai.content_improver': lazy(
    () => import('@/pages/tools/ai/content-improver/ContentImproverPage'),
  ),
  'ai.token_counter': lazy(
    () => import('@/pages/tools/ai/token-counter/TokenCounterPage'),
  ),
  'ai.timezone_convert': lazy(
    () => import('@/pages/tools/ai/timezone-convert/TimezoneConvertPage'),
  ),
  // SEO — 9 pure-JS tools via seo-runner.
  'seo.meta_tag_generator': lazy(
    () => import('@/pages/tools/seo/meta-tag-generator/MetaTagGeneratorPage'),
  ),
  'seo.h1_tag_checker': lazy(
    () => import('@/pages/tools/seo/h1-tag-checker/H1TagCheckerPage'),
  ),
  'seo.keyword_density': lazy(
    () => import('@/pages/tools/seo/keyword-density/KeywordDensityPage'),
  ),
  'seo.robots_txt_generator': lazy(
    () => import('@/pages/tools/seo/robots-txt-generator/RobotsTxtGeneratorPage'),
  ),
  'seo.sitemap_generator': lazy(
    () => import('@/pages/tools/seo/sitemap-generator/SitemapGeneratorPage'),
  ),
  'seo.schema_markup_generator': lazy(
    () => import('@/pages/tools/seo/schema-markup-generator/SchemaMarkupGeneratorPage'),
  ),
  'seo.og_tag_previewer': lazy(
    () => import('@/pages/tools/seo/og-tag-previewer/OgTagPreviewerPage'),
  ),
  'seo.canonical_url_generator': lazy(
    () => import('@/pages/tools/seo/canonical-url-generator/CanonicalUrlGeneratorPage'),
  ),
  'seo.serp_previewer': lazy(
    () => import('@/pages/tools/seo/serp-previewer/SerpPreviewerPage'),
  ),
  // File conversion — 4 LIVE text-format tools via file-conversion-runner.
  'file_conversion.env_to_json': lazy(
    () => import('@/pages/tools/file-conversion/env-to-json/EnvToJsonPage'),
  ),
  'file_conversion.csv_to_html_table': lazy(
    () => import('@/pages/tools/file-conversion/csv-to-html-table/CsvToHtmlTablePage'),
  ),
  'file_conversion.json_to_html_table': lazy(
    () => import('@/pages/tools/file-conversion/json-to-html-table/JsonToHtmlTablePage'),
  ),
  'file_conversion.tsv_converter': lazy(
    () => import('@/pages/tools/file-conversion/tsv-converter/TsvConverterPage'),
  ),
  'encoding_security.string_escape': lazy(
    () => import('@/pages/tools/encoding-security/string-escape/StringEscapePage'),
  ),
  'encoding_security.base32_encode': lazy(
    () => import('@/pages/tools/encoding-security/base32-encode/Base32EncodePage'),
  ),
  'encoding_security.base58_encode': lazy(
    () => import('@/pages/tools/encoding-security/base58-encode/Base58EncodePage'),
  ),
  'encoding_security.xml_entity_encode': lazy(
    () => import('@/pages/tools/encoding-security/xml-entity-encode/XmlEntityEncodePage'),
  ),
  'encoding_security.credit_card_validator': lazy(
    () => import('@/pages/tools/encoding-security/credit-card-validator/CreditCardValidatorPage'),
  ),
  'encoding_security.hash_generator': lazy(
    () => import('@/pages/tools/encoding-security/hash-generator/HashGeneratorPage'),
  ),
  'encoding_security.rsa_keypair_generator': lazy(
    () => import('@/pages/tools/encoding-security/rsa-keypair-generator/RsaKeypairGeneratorPage'),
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
