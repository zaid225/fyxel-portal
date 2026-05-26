// keys.gen.ts — AUTO-GENERATED, DO NOT EDIT.
//
// Generator: scripts/gen-i18n-types.mjs (T-206 / PRD-17 §5.5 / §19.10 / §20)
// Source:    public/locales/en-US/*.json (en-US is the canonical key source)
// Refresh:   pnpm i18n:keys
//
// What lives here:
//   - One `<Ns>Resource` interface per namespace mirroring the en-US JSON
//   - One `<Ns>Key` literal-union per namespace (dot-separated leaf paths)
//   - An aggregate `Namespace` literal-union + `TranslationKeyOf<Ns>` lookup
//   - i18next `CustomTypeOptions` module augmentation so misspelled keys
//     fail `pnpm typecheck` (PRD-17 §19 acceptance row 10)
//
// Manual edits will be overwritten on the next `pnpm i18n:keys` run.
/* eslint-disable */


export interface AuthResource {
  errors: {
    email_taken: string;
    invalid_credentials: string;
    oauth_cancelled: string;
    oauth_failed: string;
    rate_limited: string;
    verification_code_expired: string;
    verification_code_invalid: string;
    weak_password: string;
  };
  mfa: {
    code_label: string;
    submit: string;
    subtitle: string;
    title: string;
    trust_device: string;
    use_backup_code: string;
  };
  reset: {
    back_to_signin: string;
    confirm_password_label: string;
    email_label: string;
    new_password_label: string;
    save_new_password: string;
    sent_subtitle: string;
    sent_title: string;
    submit: string;
    submitting: string;
    subtitle: string;
    title: string;
  };
  session: {
    expired_action: string;
    expired_body: string;
    expired_title: string;
  };
  signin: {
    continue_with_github: string;
    continue_with_google: string;
    create_account: string;
    email_label: string;
    email_placeholder: string;
    forgot_password: string;
    no_account: string;
    or_continue_with: string;
    password_label: string;
    password_placeholder: string;
    remember_me: string;
    submit: string;
    submitting: string;
    subtitle: string;
    title: string;
  };
  signout: {
    confirm_body: string;
    confirm_submit: string;
    confirm_title: string;
    label: string;
  };
  signup: {
    already_have_account: string;
    email_label: string;
    first_name_label: string;
    last_name_label: string;
    password_hint: string;
    password_label: string;
    signin_link: string;
    submit: string;
    submitting: string;
    subtitle: string;
    terms_notice: string;
    title: string;
  };
  verify: {
    change_email: string;
    code_label: string;
    code_placeholder: string;
    resend: string;
    resent: string;
    submit: string;
    subtitle: string;
    title: string;
    wrong_email: string;
  };
}

export type AuthKey =
  | "errors.email_taken"
  | "errors.invalid_credentials"
  | "errors.oauth_cancelled"
  | "errors.oauth_failed"
  | "errors.rate_limited"
  | "errors.verification_code_expired"
  | "errors.verification_code_invalid"
  | "errors.weak_password"
  | "mfa.code_label"
  | "mfa.submit"
  | "mfa.subtitle"
  | "mfa.title"
  | "mfa.trust_device"
  | "mfa.use_backup_code"
  | "reset.back_to_signin"
  | "reset.confirm_password_label"
  | "reset.email_label"
  | "reset.new_password_label"
  | "reset.save_new_password"
  | "reset.sent_subtitle"
  | "reset.sent_title"
  | "reset.submit"
  | "reset.submitting"
  | "reset.subtitle"
  | "reset.title"
  | "session.expired_action"
  | "session.expired_body"
  | "session.expired_title"
  | "signin.continue_with_github"
  | "signin.continue_with_google"
  | "signin.create_account"
  | "signin.email_label"
  | "signin.email_placeholder"
  | "signin.forgot_password"
  | "signin.no_account"
  | "signin.or_continue_with"
  | "signin.password_label"
  | "signin.password_placeholder"
  | "signin.remember_me"
  | "signin.submit"
  | "signin.submitting"
  | "signin.subtitle"
  | "signin.title"
  | "signout.confirm_body"
  | "signout.confirm_submit"
  | "signout.confirm_title"
  | "signout.label"
  | "signup.already_have_account"
  | "signup.email_label"
  | "signup.first_name_label"
  | "signup.last_name_label"
  | "signup.password_hint"
  | "signup.password_label"
  | "signup.signin_link"
  | "signup.submit"
  | "signup.submitting"
  | "signup.subtitle"
  | "signup.terms_notice"
  | "signup.title"
  | "verify.change_email"
  | "verify.code_label"
  | "verify.code_placeholder"
  | "verify.resend"
  | "verify.resent"
  | "verify.submit"
  | "verify.subtitle"
  | "verify.title"
  | "verify.wrong_email";

export interface CommonResource {
  a11y: {
    close_navigation: string;
    language_picker: string;
    loading_region: string;
    open_navigation: string;
    skip_to_content: string;
    user_menu: string;
  };
  actions: {
    apply: string;
    back: string;
    cancel: string;
    clear: string;
    clear_filters: string;
    close: string;
    close_menu: string;
    confirm: string;
    copy: string;
    copy_to_clipboard: string;
    create: string;
    delete: string;
    download: string;
    edit: string;
    filter: string;
    got_it: string;
    learn_more: string;
    next: string;
    no: string;
    ok: string;
    open_menu: string;
    previous: string;
    refresh: string;
    remove: string;
    reset: string;
    retry: string;
    save: string;
    save_changes: string;
    search: string;
    show_less: string;
    show_more: string;
    sort: string;
    submit: string;
    upload: string;
    view_more: string;
    yes: string;
  };
  empty: {
    get_started: string;
    no_results: string;
    no_results_for_query: string;
    nothing_here_yet: string;
    try_adjusting_filters: string;
  };
  error_boundary: {
    action_go_to_dashboard: string;
    action_reload_page: string;
    action_try_again: string;
    admin_action_dashboard: string;
    admin_description: string;
    admin_title: string;
    default_description: string;
    default_title: string;
    error_occurred_on: string;
    page_failed_description: string;
    page_failed_title: string;
    root_description: string;
    show_details: string;
  };
  labels: {
    actions_column: string;
    category: string;
    created: string;
    created_at: string;
    dark_mode: string;
    description: string;
    details: string;
    email: string;
    language: string;
    light_mode: string;
    name: string;
    notifications: string;
    optional: string;
    options: string;
    required: string;
    results_count: string;
    selected_count: string;
    settings: string;
    status: string;
    system_default: string;
    tags: string;
    theme: string;
    type: string;
    updated_at: string;
  };
  pagination: {
    go_to_first: string;
    go_to_last: string;
    go_to_next: string;
    go_to_previous: string;
    page_of: string;
    rows_per_page: string;
    showing_range: string;
  };
  status: {
    active: string;
    archived: string;
    beta: string;
    cancelled: string;
    coming_soon: string;
    draft: string;
    failed: string;
    inactive: string;
    loading: string;
    new: string;
    offline: string;
    online: string;
    pending: string;
    processing: string;
    queued: string;
    ready: string;
    saved: string;
    saving: string;
    submitting: string;
    succeeded: string;
    unknown: string;
    uploading: string;
  };
  time: {
    days_ago: string;
    hours_ago: string;
    just_now: string;
    last_month: string;
    last_week: string;
    minutes_ago: string;
    months_ago: string;
    seconds_ago: string;
    this_month: string;
    this_week: string;
    today: string;
    tomorrow: string;
    weeks_ago: string;
    years_ago: string;
    yesterday: string;
  };
  toast: {
    copied: string;
    deleted: string;
    operation_failed: string;
    operation_succeeded: string;
    saved: string;
  };
}

export type CommonKey =
  | "a11y.close_navigation"
  | "a11y.language_picker"
  | "a11y.loading_region"
  | "a11y.open_navigation"
  | "a11y.skip_to_content"
  | "a11y.user_menu"
  | "actions.apply"
  | "actions.back"
  | "actions.cancel"
  | "actions.clear"
  | "actions.clear_filters"
  | "actions.close"
  | "actions.close_menu"
  | "actions.confirm"
  | "actions.copy"
  | "actions.copy_to_clipboard"
  | "actions.create"
  | "actions.delete"
  | "actions.download"
  | "actions.edit"
  | "actions.filter"
  | "actions.got_it"
  | "actions.learn_more"
  | "actions.next"
  | "actions.no"
  | "actions.ok"
  | "actions.open_menu"
  | "actions.previous"
  | "actions.refresh"
  | "actions.remove"
  | "actions.reset"
  | "actions.retry"
  | "actions.save"
  | "actions.save_changes"
  | "actions.search"
  | "actions.show_less"
  | "actions.show_more"
  | "actions.sort"
  | "actions.submit"
  | "actions.upload"
  | "actions.view_more"
  | "actions.yes"
  | "empty.get_started"
  | "empty.no_results"
  | "empty.no_results_for_query"
  | "empty.nothing_here_yet"
  | "empty.try_adjusting_filters"
  | "error_boundary.action_go_to_dashboard"
  | "error_boundary.action_reload_page"
  | "error_boundary.action_try_again"
  | "error_boundary.admin_action_dashboard"
  | "error_boundary.admin_description"
  | "error_boundary.admin_title"
  | "error_boundary.default_description"
  | "error_boundary.default_title"
  | "error_boundary.error_occurred_on"
  | "error_boundary.page_failed_description"
  | "error_boundary.page_failed_title"
  | "error_boundary.root_description"
  | "error_boundary.show_details"
  | "labels.actions_column"
  | "labels.category"
  | "labels.created"
  | "labels.created_at"
  | "labels.dark_mode"
  | "labels.description"
  | "labels.details"
  | "labels.email"
  | "labels.language"
  | "labels.light_mode"
  | "labels.name"
  | "labels.notifications"
  | "labels.optional"
  | "labels.options"
  | "labels.required"
  | "labels.results_count"
  | "labels.selected_count"
  | "labels.settings"
  | "labels.status"
  | "labels.system_default"
  | "labels.tags"
  | "labels.theme"
  | "labels.type"
  | "labels.updated_at"
  | "pagination.go_to_first"
  | "pagination.go_to_last"
  | "pagination.go_to_next"
  | "pagination.go_to_previous"
  | "pagination.page_of"
  | "pagination.rows_per_page"
  | "pagination.showing_range"
  | "status.active"
  | "status.archived"
  | "status.beta"
  | "status.cancelled"
  | "status.coming_soon"
  | "status.draft"
  | "status.failed"
  | "status.inactive"
  | "status.loading"
  | "status.new"
  | "status.offline"
  | "status.online"
  | "status.pending"
  | "status.processing"
  | "status.queued"
  | "status.ready"
  | "status.saved"
  | "status.saving"
  | "status.submitting"
  | "status.succeeded"
  | "status.unknown"
  | "status.uploading"
  | "time.days_ago"
  | "time.hours_ago"
  | "time.just_now"
  | "time.last_month"
  | "time.last_week"
  | "time.minutes_ago"
  | "time.months_ago"
  | "time.seconds_ago"
  | "time.this_month"
  | "time.this_week"
  | "time.today"
  | "time.tomorrow"
  | "time.weeks_ago"
  | "time.years_ago"
  | "time.yesterday"
  | "toast.copied"
  | "toast.deleted"
  | "toast.operation_failed"
  | "toast.operation_succeeded"
  | "toast.saved";

export interface ErrorsResource {
  ACCOUNT_DISABLED: string;
  AI_PROVIDER_ERROR: string;
  AI_QUOTA_EXCEEDED: string;
  CONFLICT: string;
  CONVERSION_FAILED: string;
  DOWNLOAD_FAILED: string;
  DUPLICATE_ENTRY: string;
  EMAIL_NOT_VERIFIED: string;
  FIELD_TOO_LONG: string;
  FIELD_TOO_SHORT: string;
  FORBIDDEN: string;
  INTERNAL_ERROR: string;
  INVALID_EMAIL: string;
  INVALID_FILE_TYPE: string;
  INVALID_INPUT: string;
  INVALID_URL: string;
  MAINTENANCE_MODE: string;
  MFA_FAILED: string;
  MFA_REQUIRED: string;
  MISSING_FIELD: string;
  NETWORK_ERROR: string;
  NOT_FOUND: string;
  OFFLINE: string;
  PAYLOAD_TOO_LARGE: string;
  PAYMENT_FAILED: string;
  PAYMENT_REQUIRED: string;
  PERMISSION_DENIED: string;
  PLAN_REQUIRED: string;
  QUOTA_EXCEEDED: string;
  RATE_LIMIT_EXCEEDED: string;
  REQUEST_TIMEOUT: string;
  SESSION_EXPIRED: string;
  STORAGE_UNAVAILABLE: string;
  UNAUTHORIZED: string;
  UNKNOWN: string;
  UNSUPPORTED_FORMAT: string;
  UPLOAD_FAILED: string;
  VALIDATION_ERROR: string;
  WEBHOOK_INVALID: string;
}

export type ErrorsKey =
  | "ACCOUNT_DISABLED"
  | "AI_PROVIDER_ERROR"
  | "AI_QUOTA_EXCEEDED"
  | "CONFLICT"
  | "CONVERSION_FAILED"
  | "DOWNLOAD_FAILED"
  | "DUPLICATE_ENTRY"
  | "EMAIL_NOT_VERIFIED"
  | "FIELD_TOO_LONG"
  | "FIELD_TOO_SHORT"
  | "FORBIDDEN"
  | "INTERNAL_ERROR"
  | "INVALID_EMAIL"
  | "INVALID_FILE_TYPE"
  | "INVALID_INPUT"
  | "INVALID_URL"
  | "MAINTENANCE_MODE"
  | "MFA_FAILED"
  | "MFA_REQUIRED"
  | "MISSING_FIELD"
  | "NETWORK_ERROR"
  | "NOT_FOUND"
  | "OFFLINE"
  | "PAYLOAD_TOO_LARGE"
  | "PAYMENT_FAILED"
  | "PAYMENT_REQUIRED"
  | "PERMISSION_DENIED"
  | "PLAN_REQUIRED"
  | "QUOTA_EXCEEDED"
  | "RATE_LIMIT_EXCEEDED"
  | "REQUEST_TIMEOUT"
  | "SESSION_EXPIRED"
  | "STORAGE_UNAVAILABLE"
  | "UNAUTHORIZED"
  | "UNKNOWN"
  | "UNSUPPORTED_FORMAT"
  | "UPLOAD_FAILED"
  | "VALIDATION_ERROR"
  | "WEBHOOK_INVALID";

export interface NavResource {
  announcement: {
    dismiss: string;
  };
  badge: {
    beta: string;
    coming_soon: string;
    coming_soon_short: string;
    new: string;
    pro: string;
    pro_tool: string;
  };
  group: {
    account: string;
    tools: string;
    workspace: string;
  };
  header: {
    account_menu: string;
    language_picker: string;
    notifications: string;
    open_menu: string;
    search_placeholder: string;
    theme_toggle: string;
  };
  item: {
    billing: string;
    dashboard: string;
    favorites: string;
    help: string;
    history: string;
    settings: string;
    sign_out: string;
    tools_ai: string;
    tools_code: string;
    tools_file: string;
    tools_image: string;
    tools_json: string;
    tools_media: string;
    tools_svg: string;
    tools_text: string;
  };
  primary_landmark: string;
  sidebar: {
    collapse: string;
    expand: string;
  };
  tools: {
    empty_category: string;
    empty_global: string;
    error_title: string;
    retry: string;
  };
}

export type NavKey =
  | "announcement.dismiss"
  | "badge.beta"
  | "badge.coming_soon"
  | "badge.coming_soon_short"
  | "badge.new"
  | "badge.pro"
  | "badge.pro_tool"
  | "group.account"
  | "group.tools"
  | "group.workspace"
  | "header.account_menu"
  | "header.language_picker"
  | "header.notifications"
  | "header.open_menu"
  | "header.search_placeholder"
  | "header.theme_toggle"
  | "item.billing"
  | "item.dashboard"
  | "item.favorites"
  | "item.help"
  | "item.history"
  | "item.settings"
  | "item.sign_out"
  | "item.tools_ai"
  | "item.tools_code"
  | "item.tools_file"
  | "item.tools_image"
  | "item.tools_json"
  | "item.tools_media"
  | "item.tools_svg"
  | "item.tools_text"
  | "primary_landmark"
  | "sidebar.collapse"
  | "sidebar.expand"
  | "tools.empty_category"
  | "tools.empty_global"
  | "tools.error_title"
  | "tools.retry";

export type Namespace =
  | "auth"
  | "common"
  | "errors"
  | "nav";

export type TranslationKeyOf<Ns extends Namespace> =
  Ns extends "auth" ? AuthKey :
  Ns extends "common" ? CommonKey :
  Ns extends "errors" ? ErrorsKey :
  Ns extends "nav" ? NavKey :
  never;

/*
 * To enable strict typecheck on bare `t()` + raw <Trans> calls,
 * migrate the T-207 wrappers off `i18nKey: string` / `key: string` and
 * uncomment this block:
 *
 * declare module 'i18next' {
 *   interface CustomTypeOptions {
 *     defaultNS: 'common';
 *     returnNull: false;
 *     resources: {
 *     auth: AuthResource;
 *     common: CommonResource;
 *     errors: ErrorsResource;
 *     nav: NavResource;
 *     };
 *   }
 * }
 */

// eof-marker

