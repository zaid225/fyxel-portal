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
  'image.image_filters': lazy(
    () => import('@/pages/tools/image/image-filters/ImageFiltersPage'),
  ),
  'image.profile_photo_maker': lazy(
    () => import('@/pages/tools/image/profile-photo-maker/ProfilePhotoMakerPage'),
  ),
  // Media — client-side single-frame extraction (media-client-runner).
  'media.video_screenshot': lazy(
    () => import('@/pages/tools/media/video-screenshot/VideoScreenshotPage'),
  ),
  'media.video_thumbnail': lazy(
    () => import('@/pages/tools/media/video-thumbnail/VideoThumbnailPage'),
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
  // Social media batch 2 — 11 more tools (4 pure JS, 3 AI, 3 UI preview, 1 proxy).
  'social_media.bio_character_counter': lazy(
    () => import('@/pages/tools/social-media/bio-character-counter/BioCharacterCounterPage'),
  ),
  'social_media.caption_character_counter': lazy(
    () => import('@/pages/tools/social-media/caption-character-counter/CaptionCharacterCounterPage'),
  ),
  'social_media.fancy_text_generator': lazy(
    () => import('@/pages/tools/social-media/fancy-text-generator/FancyTextGeneratorPage'),
  ),
  'social_media.instagram_engagement_calculator': lazy(
    () => import('@/pages/tools/social-media/instagram-engagement-calculator/InstagramEngagementCalculatorPage'),
  ),
  'social_media.ai_hashtag_generator': lazy(
    () => import('@/pages/tools/social-media/ai-hashtag-generator/AiHashtagGeneratorPage'),
  ),
  'social_media.instagram_bio_generator': lazy(
    () => import('@/pages/tools/social-media/instagram-bio-generator/InstagramBioGeneratorPage'),
  ),
  'social_media.linkedin_bio_generator': lazy(
    () => import('@/pages/tools/social-media/linkedin-bio-generator/LinkedinBioGeneratorPage'),
  ),
  'social_media.linkedin_post_generator': lazy(
    () => import('@/pages/tools/social-media/linkedin-post-generator/LinkedinPostGeneratorPage'),
  ),
  'social_media.imessage_chat_generator': lazy(
    () => import('@/pages/tools/social-media/imessage-chat-generator/ImessageChatGeneratorPage'),
  ),
  'social_media.og_image_generator': lazy(
    () => import('@/pages/tools/social-media/og-image-generator/OgImageGeneratorPage'),
  ),
  'social_media.youtube_thumbnail_generator': lazy(
    () => import('@/pages/tools/social-media/youtube-thumbnail-generator/YoutubeThumbnailGeneratorPage'),
  ),
  'social_media.handle_availability_checker': lazy(
    () => import('@/pages/tools/social-media/handle-availability-checker/HandleAvailabilityCheckerPage'),
  ),
  'social_media.og_multi_platform_preview': lazy(
    () => import('@/pages/tools/social-media/og-multi-platform-preview/OgMultiPlatformPreviewPage'),
  ),
  // Generators — barcode (jsbarcode).
  // Generators batch 2 — 13 more pure-JS/crypto tools via random-data runner.
  'generators.dice_roller': lazy(
    () => import('@/pages/tools/generators/dice-roller/DiceRollerPage'),
  ),
  'generators.nanoid_generator': lazy(
    () => import('@/pages/tools/generators/nanoid-generator/NanoidGeneratorPage'),
  ),
  'generators.number_sorter': lazy(
    () => import('@/pages/tools/generators/number-sorter/NumberSorterPage'),
  ),
  'generators.number_list_generator': lazy(
    () => import('@/pages/tools/generators/number-list-generator/NumberListGeneratorPage'),
  ),
  'generators.random_picker': lazy(
    () => import('@/pages/tools/generators/random-picker/RandomPickerPage'),
  ),
  'generators.random_team_generator': lazy(
    () => import('@/pages/tools/generators/random-team-generator/RandomTeamGeneratorPage'),
  ),
  'generators.random_sentence_generator': lazy(
    () => import('@/pages/tools/generators/random-sentence-generator/RandomSentenceGeneratorPage'),
  ),
  'generators.random_emoji': lazy(
    () => import('@/pages/tools/generators/random-emoji/RandomEmojiPage'),
  ),
  'generators.fake_ip_generator': lazy(
    () => import('@/pages/tools/generators/fake-ip-generator/FakeIpGeneratorPage'),
  ),
  'generators.fake_iban_generator': lazy(
    () => import('@/pages/tools/generators/fake-iban-generator/FakeIbanGeneratorPage'),
  ),
  'generators.fake_credit_card': lazy(
    () => import('@/pages/tools/generators/fake-credit-card/FakeCreditCardPage'),
  ),
  'generators.fake_person_generator': lazy(
    () => import('@/pages/tools/generators/fake-person-generator/FakePersonGeneratorPage'),
  ),
  'generators.fake_address_generator': lazy(
    () => import('@/pages/tools/generators/fake-address-generator/FakeAddressGeneratorPage'),
  ),
  'generators.random_data': lazy(
    () => import('@/pages/tools/generators/random-data/RandomDataPage'),
  ),
  'generators.barcode_generator': lazy(
    () => import('@/pages/tools/generators/barcode-generator/BarcodeGeneratorPage'),
  ),
  // Student & Academic — 2026-06-03 batch (4 pure-client-side P0 tools).
  // GPA, percentage/grade, Pomodoro timer, fraction/decimal converter.
  // Remaining 14 student tools (mind map, scheduler, OCR, AI-* etc) ship
  // in follow-up iterations per master-prd T-STUDENT-CATEGORY-2026-06-03.
  'student.gpa_calculator': lazy(
    () => import('@/pages/tools/student/gpa-calculator/GpaCalculatorPage'),
  ),
  'student.percentage_grade_calculator': lazy(
    () => import('@/pages/tools/student/percentage-grade-calculator/PercentageGradeCalculatorPage'),
  ),
  'student.pomodoro_timer': lazy(
    () => import('@/pages/tools/student/pomodoro-timer/PomodoroTimerPage'),
  ),
  'student.fraction_decimal_converter': lazy(
    () => import('@/pages/tools/student/fraction-decimal-converter/FractionDecimalConverterPage'),
  ),
  // Student & Academic — 2026-06-03 second sub-batch (4 client-side tools).
  // Essay readability, plagiarism (self-check), TTS, STT.
  'student.essay_word_counter_readability': lazy(
    () => import('@/pages/tools/student/essay-word-counter-readability/EssayWordCounterReadabilityPage'),
  ),
  'student.plagiarism_checker_basic': lazy(
    () => import('@/pages/tools/student/plagiarism-checker-basic/PlagiarismCheckerBasicPage'),
  ),
  'student.text_to_speech': lazy(
    () => import('@/pages/tools/student/text-to-speech/TextToSpeechPage'),
  ),
  'student.speech_to_text': lazy(
    () => import('@/pages/tools/student/speech-to-text/SpeechToTextPage'),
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
  // India batch 2 — 8 more tools via india-runner.
  'india.cin_validator': lazy(
    () => import('@/pages/tools/india/cin-validator/CinValidatorPage'),
  ),
  'india.tan_validator': lazy(
    () => import('@/pages/tools/india/tan-validator/TanValidatorPage'),
  ),
  'india.fssai_validator': lazy(
    () => import('@/pages/tools/india/fssai-validator/FssaiValidatorPage'),
  ),
  'india.phone_formatter': lazy(
    () => import('@/pages/tools/india/phone-formatter/PhoneFormatterPage'),
  ),
  'india.inr_formatter': lazy(
    () => import('@/pages/tools/india/inr-formatter/InrFormatterPage'),
  ),
  'india.emi_calculator': lazy(
    () => import('@/pages/tools/india/emi-calculator/EmiCalculatorPage'),
  ),
  'india.gst_calculator': lazy(
    () => import('@/pages/tools/india/gst-calculator/GstCalculatorPage'),
  ),
  'india.number_to_words': lazy(
    () => import('@/pages/tools/india/number-to-words/NumberToWordsPage'),
  ),
  'india.income_tax_estimator': lazy(
    () => import('@/pages/tools/india/income-tax-estimator/IncomeTaxEstimatorPage'),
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
  'pdf.ocr': lazy(() => import('@/pages/tools/pdf/ocr/PdfOcrPage')),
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
  'file_conversion.html_to_pdf': lazy(
    () => import('@/pages/tools/file-conversion/html-to-pdf/HtmlToPdfPage'),
  ),
  'file_conversion.docx_to_pdf': lazy(
    () => import('@/pages/tools/file-conversion/docx-to-pdf/DocxToPdfPage'),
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
  // AI batch 2 — 6 more LLM-backed tools via ai-runner.
  'ai.commit_message': lazy(
    () => import('@/pages/tools/ai/commit-message/CommitMessagePage'),
  ),
  'ai.error_explainer': lazy(
    () => import('@/pages/tools/ai/error-explainer/ErrorExplainerPage'),
  ),
  'ai.grammar_fixer': lazy(
    () => import('@/pages/tools/ai/grammar-fixer/GrammarFixerPage'),
  ),
  'ai.meta_description': lazy(
    () => import('@/pages/tools/ai/meta-description/MetaDescriptionPage'),
  ),
  'ai.title_generator': lazy(
    () => import('@/pages/tools/ai/title-generator/TitleGeneratorPage'),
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
  'seo.jsonld_validator': lazy(
    () => import('@/pages/tools/seo/jsonld-validator/JsonldValidatorPage'),
  ),
  // SEO — 4 server-bound (CORS-blocked) tools via proxy-runner.
  'seo.http_header_viewer': lazy(
    () => import('@/pages/tools/seo/http-header-viewer/HttpHeaderViewerPage'),
  ),
  'seo.page_size_checker': lazy(
    () => import('@/pages/tools/seo/page-size-checker/PageSizeCheckerPage'),
  ),
  'seo.redirect_checker': lazy(
    () => import('@/pages/tools/seo/redirect-checker/RedirectCheckerPage'),
  ),
  'seo.website_analyzer': lazy(
    () => import('@/pages/tools/seo/website-analyzer/WebsiteAnalyzerPage'),
  ),
  // SEO batch 3 — 4 more client-side analyzers (paste HTML).
  'seo.title_tag_checker': lazy(
    () => import('@/pages/tools/seo/title-tag-checker/TitleTagCheckerPage'),
  ),
  'seo.structured_data_tester': lazy(
    () => import('@/pages/tools/seo/structured-data-tester/StructuredDataTesterPage'),
  ),
  'seo.tfidf_content_tool': lazy(
    () => import('@/pages/tools/seo/tfidf-content-tool/TfidfContentToolPage'),
  ),
  'seo.accessibility_checker': lazy(
    () => import('@/pages/tools/seo/accessibility-checker/AccessibilityCheckerPage'),
  ),
  // Time/date batch 2 — 3 more calculators.
  'time_date.week_number_calculator': lazy(
    () => import('@/pages/tools/time-date/week-number-calculator/WeekNumberCalculatorPage'),
  ),
  'time_date.working_hours_calculator': lazy(
    () => import('@/pages/tools/time-date/working-hours-calculator/WorkingHoursCalculatorPage'),
  ),
  'time_date.meeting_time_planner': lazy(
    () => import('@/pages/tools/time-date/meeting-time-planner/MeetingTimePlannerPage'),
  ),
  // India batch 3 — Vehicle Reg + INR Currency.
  'india.vehicle_reg_parser': lazy(
    () => import('@/pages/tools/india/vehicle-reg-parser/VehicleRegParserPage'),
  ),
  'india.inr_currency_converter': lazy(
    () => import('@/pages/tools/india/inr-currency-converter/InrCurrencyConverterPage'),
  ),
  // Social media batch 3 — YouTube Title Generator.
  'social_media.youtube_title_generator': lazy(
    () => import('@/pages/tools/social-media/youtube-title-generator/YoutubeTitleGeneratorPage'),
  ),
  // AI batch 3 — 6 more AI tools via ai-runner.
  'ai.alt_text_generator': lazy(() => import('@/pages/tools/ai/alt-text-generator/AltTextGeneratorPage')),
  'ai.code_bug_finder': lazy(() => import('@/pages/tools/ai/code-bug-finder/CodeBugFinderPage')),
  'ai.image_caption': lazy(() => import('@/pages/tools/ai/image-caption/ImageCaptionPage')),
  'ai.json_schema_from_description': lazy(() => import('@/pages/tools/ai/json-schema-from-description/JsonSchemaFromDescriptionPage')),
  'ai.readme_generator': lazy(() => import('@/pages/tools/ai/readme-generator/ReadmeGeneratorPage')),
  'ai.sql_generator': lazy(() => import('@/pages/tools/ai/sql-generator/SqlGeneratorPage')),
  // Social media batch 4 — 3 more AI bio/caption tools.
  'social_media.twitter_bio_generator': lazy(() => import('@/pages/tools/social-media/twitter-bio-generator/TwitterBioGeneratorPage')),
  'social_media.universal_caption_generator': lazy(() => import('@/pages/tools/social-media/universal-caption-generator/UniversalCaptionGeneratorPage')),
  'social_media.youtube_description_generator': lazy(() => import('@/pages/tools/social-media/youtube-description-generator/YoutubeDescriptionGeneratorPage')),
  // India batch 4 — UPI ID Validator.
  'india.upi_id_validator': lazy(() => import('@/pages/tools/india/upi-id-validator/UpiIdValidatorPage')),
  // Networking batch 2 — 6 pure-JS handlers + pages.
  'networking.email_extractor': lazy(() => import('@/pages/tools/networking/email-extractor/EmailExtractorPage')),
  'networking.domain_extractor': lazy(() => import('@/pages/tools/networking/domain-extractor/DomainExtractorPage')),
  'networking.href_extractor': lazy(() => import('@/pages/tools/networking/href-extractor/HrefExtractorPage')),
  'networking.ip_format_converter': lazy(() => import('@/pages/tools/networking/ip-format-converter/IpFormatConverterPage')),
  'networking.random_mac_generator': lazy(() => import('@/pages/tools/networking/random-mac-generator/RandomMacGeneratorPage')),
  'networking.url_validator_bulk': lazy(() => import('@/pages/tools/networking/url-validator-bulk/UrlValidatorBulkPage')),
  'networking.mac_address_lookup': lazy(() => import('@/pages/tools/networking/mac-address-lookup/MacAddressLookupPage')),
  // Math batch 2 — 7 more calculators + converters.
  'math.electrical_unit_converter': lazy(() => import('@/pages/tools/math/electrical-unit-converter/ElectricalUnitConverterPage')),
  'math.power_unit_converter': lazy(() => import('@/pages/tools/math/power-unit-converter/PowerUnitConverterPage')),
  'math.fuel_efficiency_converter': lazy(() => import('@/pages/tools/math/fuel-efficiency-converter/FuelEfficiencyConverterPage')),
  'math.engineering_unit_converter': lazy(() => import('@/pages/tools/math/engineering-unit-converter/EngineeringUnitConverterPage')),
  'math.bitwise_calculator': lazy(() => import('@/pages/tools/math/bitwise-calculator/BitwiseCalculatorPage')),
  'math.sample_size_calculator': lazy(() => import('@/pages/tools/math/sample-size-calculator/SampleSizeCalculatorPage')),
  'math.time_duration_calculator': lazy(() => import('@/pages/tools/math/time-duration-calculator/TimeDurationCalculatorPage')),
  // File conversion batch 3 — 13 more data-format transforms.
  'file_conversion.json_to_markdown': lazy(() => import('@/pages/tools/file-conversion/json-to-markdown/JsonToMarkdownPage')),
  'file_conversion.json_to_sql': lazy(() => import('@/pages/tools/file-conversion/json-to-sql/JsonToSqlPage')),
  'file_conversion.csv_to_sql': lazy(() => import('@/pages/tools/file-conversion/csv-to-sql/CsvToSqlPage')),
  'file_conversion.sql_to_json': lazy(() => import('@/pages/tools/file-conversion/sql-to-json/SqlToJsonPage')),
  'file_conversion.sql_to_csv': lazy(() => import('@/pages/tools/file-conversion/sql-to-csv/SqlToCsvPage')),
  'file_conversion.csv_to_xml': lazy(() => import('@/pages/tools/file-conversion/csv-to-xml/CsvToXmlPage')),
  'file_conversion.xml_to_yaml': lazy(() => import('@/pages/tools/file-conversion/xml-to-yaml/XmlToYamlPage')),
  'file_conversion.html_to_json': lazy(() => import('@/pages/tools/file-conversion/html-to-json/HtmlToJsonPage')),
  'file_conversion.html_to_yaml': lazy(() => import('@/pages/tools/file-conversion/html-to-yaml/HtmlToYamlPage')),
  'file_conversion.html_to_pug': lazy(() => import('@/pages/tools/file-conversion/html-to-pug/HtmlToPugPage')),
  'file_conversion.xlsx_to_json': lazy(() => import('@/pages/tools/file-conversion/xlsx-to-json/XlsxToJsonPage')),
  'file_conversion.xlsx_to_html': lazy(() => import('@/pages/tools/file-conversion/xlsx-to-html/XlsxToHtmlPage')),
  'file_conversion.json_to_xlsx': lazy(() => import('@/pages/tools/file-conversion/json-to-xlsx/JsonToXlsxPage')),
  // Inventory aliases — same handler/page as the canonical tool.
  'time_date.week_number': lazy(() => import('@/pages/tools/time-date/week-number-calculator/WeekNumberCalculatorPage')),
  'seo.tf_idf': lazy(() => import('@/pages/tools/seo/tfidf-content-tool/TfidfContentToolPage')),
  // Batch 4 — 12 more client-side tools.
  'seo.noindex_checker': lazy(() => import('@/pages/tools/seo/noindex-checker/NoindexCheckerPage')),
  'seo.favicon_checker': lazy(() => import('@/pages/tools/seo/favicon-checker/FaviconCheckerPage')),
  'encoding_security.pdf_signature_check': lazy(() => import('@/pages/tools/encoding-security/pdf-signature-check/PdfSignatureCheckPage')),
  'css.preprocessor_converter': lazy(() => import('@/pages/tools/css/preprocessor-converter/PreprocessorConverterPage')),
  'svg.svg_stroke_to_fill': lazy(() => import('@/pages/tools/svg/svg-stroke-to-fill/SvgStrokeToFillPage')),
  'text.text_to_handwriting': lazy(() => import('@/pages/tools/text/text-to-handwriting/TextToHandwritingPage')),
  'pdf.metadata': lazy(() => import('@/pages/tools/pdf/metadata/PdfMetadataPage')),
  'image.image_metadata': lazy(() => import('@/pages/tools/image/image-metadata/ImageMetadataPage')),
  'math.geometry_calculator': lazy(() => import('@/pages/tools/math/geometry-calculator/GeometryCalculatorPage')),
  'math.matrix_toolkit': lazy(() => import('@/pages/tools/math/matrix-toolkit/MatrixToolkitPage')),
  'code.code_formatter': lazy(() => import('@/pages/tools/code/code-formatter/CodeFormatterPage')),
  'code.json_to_code_hub': lazy(() => import('@/pages/tools/code/json-to-code-hub/JsonToCodeHubPage')),
  // Batch 5 — 7 more client-side tools (PKI + paste-HTML SEO + canvas).
  'seo.backlink_extractor': lazy(() => import('@/pages/tools/seo/backlink-extractor/BacklinkExtractorPage')),
  'seo.seo_content_checker': lazy(() => import('@/pages/tools/seo/seo-content-checker/SeoContentCheckerPage')),
  'networking.ssl_cert_decoder': lazy(() => import('@/pages/tools/networking/ssl-cert-decoder/SslCertDecoderPage')),
  'networking.ssl_cert_format_converter': lazy(() => import('@/pages/tools/networking/ssl-cert-format-converter/SslCertFormatConverterPage')),
  'image.image_splitter': lazy(() => import('@/pages/tools/image/image-splitter/ImageSplitterPage')),
  'file_conversion.docx_to_html': lazy(() => import('@/pages/tools/file-conversion/docx-to-html/DocxToHtmlPage')),
  'file_conversion.image_batch_convert': lazy(() => import('@/pages/tools/file-conversion/image-batch-convert/ImageBatchConvertPage')),
  // Batch 6 — 41 server-bound tools via proxy-runner (stubs until backend ships routes).
  'seo.backlink_checker': lazy(() => import('@/pages/tools/seo/backlink-checker/BacklinkCheckerPage')),
  'seo.keyword_research': lazy(() => import('@/pages/tools/seo/keyword-research/KeywordResearchPage')),
  'seo.lighthouse_lite': lazy(() => import('@/pages/tools/seo/lighthouse-lite/LighthouseLitePage')),
  'seo.serp_rank': lazy(() => import('@/pages/tools/seo/serp-rank/SerpRankPage')),
  'networking.http2_checker': lazy(() => import('@/pages/tools/networking/http2-checker/Http2CheckerPage')),
  'networking.http_request_inspector': lazy(() => import('@/pages/tools/networking/http-request-inspector/HttpRequestInspectorPage')),
  'networking.security_headers_analyzer': lazy(() => import('@/pages/tools/networking/security-headers-analyzer/SecurityHeadersAnalyzerPage')),
  'networking.traceroute_simulator': lazy(() => import('@/pages/tools/networking/traceroute-simulator/TracerouteSimulatorPage')),
  'pdf.password_add': lazy(() => import('@/pages/tools/pdf/password-add/PdfPasswordAddPage')),
  'pdf.password_remove': lazy(() => import('@/pages/tools/pdf/password-remove/PdfPasswordRemovePage')),
  'pdf.to_docx': lazy(() => import('@/pages/tools/pdf/to-docx/PdfToDocxPage')),
  'pdf.url_to_pdf': lazy(() => import('@/pages/tools/pdf/url-to-pdf/PdfUrlToPdfPage')),
  'media.transcribe': lazy(() => import('@/pages/tools/media/transcribe/MediaTranscribePage')),
  'media.podcast_transcribe': lazy(() => import('@/pages/tools/media/podcast-transcribe/PodcastTranscribePage')),
  'media.youtube_transcript': lazy(() => import('@/pages/tools/media/youtube-transcript/YoutubeTranscriptPage')),
  'media.video_mute': lazy(() => import('@/pages/tools/media/video-mute/VideoMutePage')),
  'media.video_resize': lazy(() => import('@/pages/tools/media/video-resize/VideoResizePage')),
  'media.video_trim': lazy(() => import('@/pages/tools/media/video-trim/VideoTrimPage')),
  'media.video_subtitles': lazy(() => import('@/pages/tools/media/video-subtitles/VideoSubtitlesPage')),
  'media.video_compress': lazy(() => import('@/pages/tools/media/video-compress/VideoCompressPage')),
  'media.video_convert': lazy(() => import('@/pages/tools/media/video-convert/VideoConvertPage')),
  'media.video_extract_audio': lazy(() => import('@/pages/tools/media/video-extract-audio/VideoExtractAudioPage')),
  'media.video_to_gif': lazy(() => import('@/pages/tools/media/video-to-gif/VideoToGifPage')),
  'media.gif_to_video': lazy(() => import('@/pages/tools/media/gif-to-video/GifToVideoPage')),
  'media.audio_convert': lazy(() => import('@/pages/tools/media/audio-convert/AudioConvertPage')),
  'media.audio_trim': lazy(() => import('@/pages/tools/media/audio-trim/AudioTrimPage')),
  'media.animated_convert': lazy(() => import('@/pages/tools/media/animated-convert/AnimatedConvertPage')),
  'file_conversion.azw3_to_pdf': lazy(() => import('@/pages/tools/file-conversion/azw3-to-pdf/Azw3ToPdfPage')),
  'file_conversion.epub_to_pdf': lazy(() => import('@/pages/tools/file-conversion/epub-to-pdf/EpubToPdfPage')),
  'file_conversion.mobi_to_pdf': lazy(() => import('@/pages/tools/file-conversion/mobi-to-pdf/MobiToPdfPage')),
  'file_conversion.pptx_to_pdf': lazy(() => import('@/pages/tools/file-conversion/pptx-to-pdf/PptxToPdfPage')),
  'file_conversion.odt_to_docx': lazy(() => import('@/pages/tools/file-conversion/odt-to-docx/OdtToDocxPage')),
  'file_conversion.rtf_to_docx': lazy(() => import('@/pages/tools/file-conversion/rtf-to-docx/RtfToDocxPage')),
  'image.image_bg_remover': lazy(() => import('@/pages/tools/image/image-bg-remover/ImageBgRemoverPage')),
  'image.image_blur_faces': lazy(() => import('@/pages/tools/image/image-blur-faces/ImageBlurFacesPage')),
  'image.image_object_remover': lazy(() => import('@/pages/tools/image/image-object-remover/ImageObjectRemoverPage')),
  'image.image_upscaler': lazy(() => import('@/pages/tools/image/image-upscaler/ImageUpscalerPage')),
  'image.image_watermark_remove': lazy(() => import('@/pages/tools/image/image-watermark-remove/ImageWatermarkRemovePage')),
  'image.ai_screenshot_to_code': lazy(() => import('@/pages/tools/image/ai-screenshot-to-code/AiScreenshotToCodePage')),
  'india.hsn_code_search': lazy(() => import('@/pages/tools/india/hsn-code-search/HsnCodeSearchPage')),
  'social_media.reddit_video_downloader': lazy(() => import('@/pages/tools/social-media/reddit-video-downloader/RedditVideoDownloaderPage')),
  // Networking — 1 server-bound (raw TCP) tool via proxy-runner.
  'networking.port_checker': lazy(
    () => import('@/pages/tools/networking/port-checker/PortCheckerPage'),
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
  // Student & Academic — 2026-06-03 final sub-batch (6 pure-client + 4 AI).
  'student.scientific_calculator': lazy(
    () => import('@/pages/tools/student/scientific-calculator/ScientificCalculatorPage'),
  ),
  'student.graphing_calculator': lazy(
    () => import('@/pages/tools/student/graphing-calculator/GraphingCalculatorPage'),
  ),
  'student.timetable_builder': lazy(
    () => import('@/pages/tools/student/timetable-builder/TimetableBuilderPage'),
  ),
  'student.mind_map_basic': lazy(
    () => import('@/pages/tools/student/mind-map-basic/MindMapBasicPage'),
  ),
  'student.pdf_highlighter': lazy(
    () => import('@/pages/tools/student/pdf-highlighter/PdfHighlighterPage'),
  ),
  'student.handwriting_ocr': lazy(
    () => import('@/pages/tools/student/handwriting-ocr/HandwritingOcrPage'),
  ),
  // Student & Academic — 4 AI tools (route through /api/ai/run/:tool_id).
  'student.ai_essay_paraphraser': lazy(
    () => import('@/pages/tools/student/ai-essay-paraphraser/AiEssayParaphraserPage'),
  ),
  'student.ai_citation_generator': lazy(
    () => import('@/pages/tools/student/ai-citation-generator/AiCitationGeneratorPage'),
  ),
  'student.ai_flashcard_generator': lazy(
    () => import('@/pages/tools/student/ai-flashcard-generator/AiFlashcardGeneratorPage'),
  ),
  'student.ai_study_notes_summarizer': lazy(
    () => import('@/pages/tools/student/ai-study-notes-summarizer/AiStudyNotesSummarizerPage'),
  ),
  // Text — 1 large client-side + 4 AI tools.
  'text.email_template_gallery': lazy(
    () => import('@/pages/tools/text/email-template-gallery/EmailTemplateGalleryPage'),
  ),
  'text.ai_paraphraser': lazy(
    () => import('@/pages/tools/text/ai-paraphraser/AiParaphraserPage'),
  ),
  'text.ai_grammar_spell_checker': lazy(
    () => import('@/pages/tools/text/ai-grammar-spell-checker/AiGrammarSpellCheckerPage'),
  ),
  'text.ai_tone_detector': lazy(
    () => import('@/pages/tools/text/ai-tone-detector/AiToneDetectorPage'),
  ),
  'text.ai_email_builder': lazy(
    () => import('@/pages/tools/text/ai-email-builder/AiEmailBuilderPage'),
  ),
  // Generators — FAQ Generator (two-tab: AI + offline/random).
  'generators.faq_generator': lazy(
    () => import('@/pages/tools/generators/faq-generator/FaqGeneratorPage'),
  ),
  // Generators Batch 4 — AI generator pages.
  'generators.business_name_generator': lazy(() => import('@/pages/tools/generators/business-name-generator/BusinessNameGeneratorPage')),
  'generators.slogan_generator': lazy(() => import('@/pages/tools/generators/slogan-generator/SloganGeneratorPage')),
  'generators.cta_generator': lazy(() => import('@/pages/tools/generators/cta-generator/CtaGeneratorPage')),
  // Generators Batch 3 — username, coupon-code, invoice-id.
  'generators.username_generator': lazy(
    () => import('@/pages/tools/generators/username-generator/UsernameGeneratorPage'),
  ),
  'generators.coupon_code_generator': lazy(
    () => import('@/pages/tools/generators/coupon-code-generator/CouponCodeGeneratorPage'),
  ),
  'generators.invoice_id_generator': lazy(
    () => import('@/pages/tools/generators/invoice-id-generator/InvoiceIdGeneratorPage'),
  ),
  // Writing Intelligence — AI Text Humanizer + AI Text Detector (pro-gated).
  'ai.text_humanizer': lazy(
    () => import('@/pages/tools/ai/text-humanizer/TextHumanizerPage'),
  ),
  'ai.ai_text_detector': lazy(
    () => import('@/pages/tools/ai/ai-text-detector/AiTextDetectorPage'),
  ),
  // Writing Coach — 3 structured AI tools (StructuredToolShell, read-only diagnosis).
  'writing.reverse_outliner': lazy(
    () => import('@/pages/tools/writing/reverse-outliner/ReverseOutlinerPage'),
  ),
  'writing.feedback_decoder': lazy(
    () => import('@/pages/tools/writing/feedback-decoder/FeedbackDecoderPage'),
  ),
  'writing.outline_builder': lazy(
    () => import('@/pages/tools/writing/outline-builder/OutlineBuilderPage'),
  ),
  // Writing Coach (Tier 3) — graph + flagged-sentence diagnosis tools.
  'writing.argument_mapper': lazy(
    () => import('@/pages/tools/writing/argument-mapper/ArgumentMapperPage'),
  ),
  'writing.clarity_pass': lazy(
    () => import('@/pages/tools/writing/clarity-pass/ClarityPassPage'),
  ),
  // AI detection + blog writer — stub pages (route/i18n/registry surface).
  // Batches I / V / B replace the page bodies with the real runners.
  'ai.image_detection': lazy(
    () => import('@/pages/tools/ai/ai-image-detector/AiImageDetectorPage'),
  ),
  'ai.video_detection': lazy(
    () => import('@/pages/tools/ai/ai-video-detector/AiVideoDetectorPage'),
  ),
  'ai.blog_writer': lazy(
    () => import('@/pages/tools/ai/blog-writer/BlogWriterPage'),
  ),
  // Domain Valuation hub (4-tools program) — registered so
  // /tools/<category>/domain-valuation deep-links render the same hub the
  // dedicated /tools/domains route (App.tsx) mounts. See
  // src/pages/tools/domains/DomainsHubShippedPage.tsx for why this is a
  // thin wrapper rather than the hub itself.
  'domains.valuation': lazy(
    () => import('@/pages/tools/domains/DomainsHubShippedPage'),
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
