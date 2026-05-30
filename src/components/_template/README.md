# `_template/` — shared component starting point

> **T-284 / PRD-19 §22.8 + §23.** This folder ships canonical copy-paste
> templates for new shared components in `nexvert-portal/src/components/`.
> It is **deliberately not** wired into any route — none of these files
> render in the running app. They exist as documentation-in-code that
> the lint guardrails (`lint-i18n`, `lint-error-codes`, `lint-audit-values`)
> will hold every new component to.

## When to use this folder

You should copy a file out of `_template/` (rather than write a new
component from scratch) when:

- You're adding a new shared component to `src/components/` that will be
  rendered on more than one page.
- You want the contributor reading your PR to land on a familiar shape
  (header / description / footer slots, `*Key` prop convention, no
  hardcoded English).
- You don't want to spend three iterations re-deriving the
  `<Trans>` + `usePlural` + `useSelect` import wiring.

You should **NOT** copy from this folder when:

- You're modifying an existing component (use the existing component's
  conventions; consistency inside a single file beats consistency with
  the template).
- You're writing a page-level component under `src/pages/` (pages have
  their own structural conventions — see `src/pages/tools/index.tsx`).
- You're writing a shadcn primitive replacement (those live in
  `src/components/ui/` and follow shadcn's own conventions, not
  Nexvert-specific ones).

## The five patterns

`Component.template.tsx` walks through the five canonical patterns
(A–E). The patterns themselves are documented at the top of that file;
this README is the index, not the textbook.

| Pattern | When to use | Example in template |
|---|---|---|
| **A** — `*Key` prop convention (PRD-19 §5) | Caller controls the copy; component is generic | `TemplateCard` |
| **B** — Internal `useTranslation()` (PRD-17 §5.4) | Copy is structurally owned by the component | `TemplateInternalCopyButton` |
| **C** — `<Trans>` with inline elements (PRD-17 §17) | Translation embeds links / `<strong>` / `<em>` | `TemplateTermsLine` |
| **D** — `usePlural` for plural rules (PRD-17 §5.6) | `{count, plural, …}` ICU patterns | `TemplateFavoritesCount` |
| **E** — `useSelect` for select rules (PRD-17 §5.6) | `{kind, select, …}` ICU patterns | `TemplateRunOutcomeBadge` |

## The `*Key` prop suffix family

Per PRD-19 §5, any prop name ending in one of these suffixes is
reserved for i18n keys (NOT display strings):

```
*Key
*Title
*Description
*Label
*Placeholder
*HelperText
*ErrorMessage
```

The lint script (`lint-i18n`, T-281 / T-285) trusts that:

1. A string literal passed to a prop with one of these suffixes is an
   i18n key (no warning).
2. A variable passed to one of these props whose own name also ends
   in a reserved suffix is transitively trusted.
3. Any other display-text prop (`title`, `description`, `label`,
   `placeholder`, `helperText`, `errorMessage`, `aria-label`,
   `aria-description`) must receive a `t(…)` call or a variable named
   with a reserved suffix.

Anti-patterns that lint will flag:

```tsx
// ❌ Hardcoded English in a display prop.
<TemplateCard title="No favorites yet" />

// ❌ Wrong suffix — `titleText` is not a reserved name.
<TemplateCard titleText="favorites.empty_state.title" />

// ❌ Inline concatenation with t().
<Button>{t('greeting') + ' ' + user.name}</Button>
```

Correct patterns:

```tsx
// ✅ Caller passes an i18n key via a reserved-suffix prop.
<TemplateCard titleKey="favorites.empty_state.title" ns="favorites" />

// ✅ Interpolation via named values.
<Button>{t('greeting.hello', { name: user.name })}</Button>

// ✅ Inline elements via <Trans>.
<Trans i18nKey="favorites.empty_state.tip" components={[<a href="/help" />]} />
```

## Where the translation values live

Adding a key is a JSON-file edit, never a code edit:

```
nexvert-portal/public/locales/<lng>/<namespace>.json
                                ^^^^^                  ^^^^^^^^^^^^^^
                                en-US, es-ES, hi-IN    common, nav, errors, auth, …
```

The `_template.*` key family used in the template file lives in
`common.json` under the `_template` group. Those keys are
**intentionally never displayed in the running app** — they exist so
the template renders correctly inside Storybook / Vitest fixtures
without polluting real product copy. Treat them as fixture data.

## Cross-repo parity

`nexvert-admin/src/components/_template/Component.template.tsx` is a
byte-identical sibling of this folder's template file. A future
`lint:template-sync` CI gate will verify the two stay aligned. If you
edit the portal template, mirror the change to the admin copy in the
same PR.

Translation JSON files **do not** need to be byte-identical — each repo
owns its own `common.json` / `nav.json` etc. — but the schema and key
names for the `_template.*` family should match across repos so the
copied template renders consistently when someone bootstraps a new
admin component from it.

## Removing this folder

Once every shared component in the repo has been migrated to follow
PRD-19's conventions (Boy Scout rule + dedicated migration PR series —
see PRD-19 §10), this folder can be archived to `docs/i18n/templates/`
without code churn — nothing imports from it.

Tracking ticket for the archival: deferred until after Phase 4 hand-off
(the migration backlog will tell us when the templates have outlived
their usefulness).
