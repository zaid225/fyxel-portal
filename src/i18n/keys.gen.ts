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
  _template: {
    _comment: string;
    favorites_count: string;
    run_outcome: string;
    terms: string;
  };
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
  | "_template._comment"
  | "_template.favorites_count"
  | "_template.run_outcome"
  | "_template.terms"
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

export interface IntegrationsDriveResource {
  common: {
    providerName: string;
    providerNameShort: string;
  };
  connect: {
    button: {
      idle: string;
      loading: string;
      manage: string;
      reconnect: string;
    };
    consentHint: string;
    scopes: {
      drive_file: string;
      drive_readonly: string;
      userinfo_email: string;
    };
    subtitle: string;
    title: string;
  };
  disconnect: {
    button: string;
    confirm: {
      body: string;
      cancel: string;
      ok: string;
      title: string;
    };
    error: string;
    success: string;
  };
  errors: {
    action: {
      cancel: string;
      contactSupport: string;
      dismiss: string;
      openDrive: string;
      openSettings: string;
      reconnect: string;
      retry: string;
      viewDetails: string;
    };
    code: {
      DRIVE_CONFIG_MISSING: string;
      DRIVE_EXPORT_ARTIFACT_GONE: string;
      DRIVE_EXPORT_DAILY_LIMIT: string;
      DRIVE_EXPORT_FILENAME_INVALID: string;
      DRIVE_EXPORT_FOLDER_GONE: string;
      DRIVE_EXPORT_NAME_COLLISION_LIMIT: string;
      DRIVE_EXPORT_NETWORK_FAIL: string;
      DRIVE_EXPORT_OVERSIZE: string;
      DRIVE_EXPORT_QUOTA_EXCEEDED: string;
      DRIVE_EXPORT_TOKEN_EXPIRED_MID_UPLOAD: string;
      DRIVE_IMPORT_FILE_GONE: string;
      DRIVE_IMPORT_NETWORK_FAIL: string;
      DRIVE_IMPORT_OVERSIZE: string;
      DRIVE_IMPORT_UNEXPORTABLE: string;
      DRIVE_NOT_CONNECTED: string;
      DRIVE_OAUTH_ACCOUNT_CONFLICT: string;
      DRIVE_OAUTH_CLIENT_MISCONFIG: string;
      DRIVE_OAUTH_CODE_EXCHANGE_FAIL: string;
      DRIVE_OAUTH_DB_WRITE_FAIL: string;
      DRIVE_OAUTH_DISCONNECT_FAIL: string;
      DRIVE_OAUTH_ENCRYPTION_FAIL: string;
      DRIVE_OAUTH_GOOGLE_TIMEOUT: string;
      DRIVE_OAUTH_ID_TOKEN_INVALID: string;
      DRIVE_OAUTH_SCOPE_INCOMPLETE: string;
      DRIVE_OAUTH_STATE_INVALID: string;
      DRIVE_OAUTH_STATUS_READ_FAIL: string;
      DRIVE_OAUTH_USER_DENIED: string;
      DRIVE_RATE_LIMITED: string;
      DRIVE_REAUTH_REQUIRED: string;
      DRIVE_SCOPE_UPGRADE_NEEDED: string;
      DRIVE_TOKEN_REFRESH_FAIL: string;
      DRIVE_UNKNOWN: string;
    };
  };
  export: {
    bulk: {
      cta: string;
      openFolder: string;
      subtitle: string;
      summary: string;
      title: string;
    };
    buttonDone: string;
    buttonLabel: string;
    buttonLoading: string;
    cancel: string;
    cancelConfirm: {
      body: string;
      cancel: string;
      ok: string;
      title: string;
    };
    folder: {
      autocreatedHint: string;
      default: string;
      missing: string;
    };
    openInDrive: string;
    openInDriveFolder: string;
    preference: {
      subtitle: string;
      title: string;
      toggleOff: string;
      toggleOn: string;
    };
    successToast: string;
    successToastWithLink: string;
  };
  import: {
    actions: {
      cancel: string;
      openTool: string;
      retryAll: string;
      viewDetails: string;
    };
    cancelConfirm: {
      body: string;
      cancel: string;
      ok: string;
      title: string;
    };
    progress: {
      allDone: string;
      downloading: string;
      fileDone: string;
      fileFailed: string;
      fullyFailed: string;
      partialFailure: string;
      queued: string;
      title: string;
    };
    successToast: string;
  };
  picker: {
    breadcrumb: {
      root: string;
    };
    columns: {
      modified: string;
      name: string;
      owner: string;
      size: string;
    };
    filter: {
      myDrive: string;
      recent: string;
      sharedWithMe: string;
      starred: string;
    };
    open: string;
    searchPlaceholder: string;
    selectionTray: {
      import: string;
      removeAll: string;
      removeOne: string;
      title: string;
    };
    states: {
      connectPrompt: string;
      emptyFolder: string;
      emptySearch: string;
      errorForbidden: string;
      errorNetwork: string;
      loading: string;
    };
    title: string;
  };
  scopeUpgrade: {
    banner: {
      body: string;
      cta: string;
      dismiss: string;
      title: string;
    };
    success: string;
  };
  size: {
    bytes: string;
    gigabytes: string;
    kilobytes: string;
    megabytes: string;
  };
  states: {
    empty: string;
    loading: string;
    retryCountdown: string;
    retrying: string;
    syncing: string;
  };
  status: {
    connected: string;
    connectedAs: string;
    connectedAt: string;
    disconnected: string;
    expiringSoon: string;
    quotaTight: string;
    revoked: string;
    scopeIncomplete: string;
  };
  time: {
    daysAgo: string;
    hoursAgo: string;
    justNow: string;
    minutesAgo: string;
  };
}

export type IntegrationsDriveKey =
  | "common.providerName"
  | "common.providerNameShort"
  | "connect.button.idle"
  | "connect.button.loading"
  | "connect.button.manage"
  | "connect.button.reconnect"
  | "connect.consentHint"
  | "connect.scopes.drive_file"
  | "connect.scopes.drive_readonly"
  | "connect.scopes.userinfo_email"
  | "connect.subtitle"
  | "connect.title"
  | "disconnect.button"
  | "disconnect.confirm.body"
  | "disconnect.confirm.cancel"
  | "disconnect.confirm.ok"
  | "disconnect.confirm.title"
  | "disconnect.error"
  | "disconnect.success"
  | "errors.action.cancel"
  | "errors.action.contactSupport"
  | "errors.action.dismiss"
  | "errors.action.openDrive"
  | "errors.action.openSettings"
  | "errors.action.reconnect"
  | "errors.action.retry"
  | "errors.action.viewDetails"
  | "errors.code.DRIVE_CONFIG_MISSING"
  | "errors.code.DRIVE_EXPORT_ARTIFACT_GONE"
  | "errors.code.DRIVE_EXPORT_DAILY_LIMIT"
  | "errors.code.DRIVE_EXPORT_FILENAME_INVALID"
  | "errors.code.DRIVE_EXPORT_FOLDER_GONE"
  | "errors.code.DRIVE_EXPORT_NAME_COLLISION_LIMIT"
  | "errors.code.DRIVE_EXPORT_NETWORK_FAIL"
  | "errors.code.DRIVE_EXPORT_OVERSIZE"
  | "errors.code.DRIVE_EXPORT_QUOTA_EXCEEDED"
  | "errors.code.DRIVE_EXPORT_TOKEN_EXPIRED_MID_UPLOAD"
  | "errors.code.DRIVE_IMPORT_FILE_GONE"
  | "errors.code.DRIVE_IMPORT_NETWORK_FAIL"
  | "errors.code.DRIVE_IMPORT_OVERSIZE"
  | "errors.code.DRIVE_IMPORT_UNEXPORTABLE"
  | "errors.code.DRIVE_NOT_CONNECTED"
  | "errors.code.DRIVE_OAUTH_ACCOUNT_CONFLICT"
  | "errors.code.DRIVE_OAUTH_CLIENT_MISCONFIG"
  | "errors.code.DRIVE_OAUTH_CODE_EXCHANGE_FAIL"
  | "errors.code.DRIVE_OAUTH_DB_WRITE_FAIL"
  | "errors.code.DRIVE_OAUTH_DISCONNECT_FAIL"
  | "errors.code.DRIVE_OAUTH_ENCRYPTION_FAIL"
  | "errors.code.DRIVE_OAUTH_GOOGLE_TIMEOUT"
  | "errors.code.DRIVE_OAUTH_ID_TOKEN_INVALID"
  | "errors.code.DRIVE_OAUTH_SCOPE_INCOMPLETE"
  | "errors.code.DRIVE_OAUTH_STATE_INVALID"
  | "errors.code.DRIVE_OAUTH_STATUS_READ_FAIL"
  | "errors.code.DRIVE_OAUTH_USER_DENIED"
  | "errors.code.DRIVE_RATE_LIMITED"
  | "errors.code.DRIVE_REAUTH_REQUIRED"
  | "errors.code.DRIVE_SCOPE_UPGRADE_NEEDED"
  | "errors.code.DRIVE_TOKEN_REFRESH_FAIL"
  | "errors.code.DRIVE_UNKNOWN"
  | "export.bulk.cta"
  | "export.bulk.openFolder"
  | "export.bulk.subtitle"
  | "export.bulk.summary"
  | "export.bulk.title"
  | "export.buttonDone"
  | "export.buttonLabel"
  | "export.buttonLoading"
  | "export.cancel"
  | "export.cancelConfirm.body"
  | "export.cancelConfirm.cancel"
  | "export.cancelConfirm.ok"
  | "export.cancelConfirm.title"
  | "export.folder.autocreatedHint"
  | "export.folder.default"
  | "export.folder.missing"
  | "export.openInDrive"
  | "export.openInDriveFolder"
  | "export.preference.subtitle"
  | "export.preference.title"
  | "export.preference.toggleOff"
  | "export.preference.toggleOn"
  | "export.successToast"
  | "export.successToastWithLink"
  | "import.actions.cancel"
  | "import.actions.openTool"
  | "import.actions.retryAll"
  | "import.actions.viewDetails"
  | "import.cancelConfirm.body"
  | "import.cancelConfirm.cancel"
  | "import.cancelConfirm.ok"
  | "import.cancelConfirm.title"
  | "import.progress.allDone"
  | "import.progress.downloading"
  | "import.progress.fileDone"
  | "import.progress.fileFailed"
  | "import.progress.fullyFailed"
  | "import.progress.partialFailure"
  | "import.progress.queued"
  | "import.progress.title"
  | "import.successToast"
  | "picker.breadcrumb.root"
  | "picker.columns.modified"
  | "picker.columns.name"
  | "picker.columns.owner"
  | "picker.columns.size"
  | "picker.filter.myDrive"
  | "picker.filter.recent"
  | "picker.filter.sharedWithMe"
  | "picker.filter.starred"
  | "picker.open"
  | "picker.searchPlaceholder"
  | "picker.selectionTray.import"
  | "picker.selectionTray.removeAll"
  | "picker.selectionTray.removeOne"
  | "picker.selectionTray.title"
  | "picker.states.connectPrompt"
  | "picker.states.emptyFolder"
  | "picker.states.emptySearch"
  | "picker.states.errorForbidden"
  | "picker.states.errorNetwork"
  | "picker.states.loading"
  | "picker.title"
  | "scopeUpgrade.banner.body"
  | "scopeUpgrade.banner.cta"
  | "scopeUpgrade.banner.dismiss"
  | "scopeUpgrade.banner.title"
  | "scopeUpgrade.success"
  | "size.bytes"
  | "size.gigabytes"
  | "size.kilobytes"
  | "size.megabytes"
  | "states.empty"
  | "states.loading"
  | "states.retryCountdown"
  | "states.retrying"
  | "states.syncing"
  | "status.connected"
  | "status.connectedAs"
  | "status.connectedAt"
  | "status.disconnected"
  | "status.expiringSoon"
  | "status.quotaTight"
  | "status.revoked"
  | "status.scopeIncomplete"
  | "time.daysAgo"
  | "time.hoursAgo"
  | "time.justNow"
  | "time.minutesAgo";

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
    drafts: string;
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
  search: {
    close: string;
    error_retry: string;
    error_title: string;
    group_count: string;
    loading: string;
    no_results: string;
    no_results_hint: string;
    placeholder: string;
    placeholder_hint: string;
    results_status: string;
    scope_all: string;
    scope_label: string;
    section_ai: string;
    section_featured: string;
    section_recent: string;
    trigger_label: string;
    view_all_in: string;
    view_all_tools: string;
  };
  sidebar: {
    collapse: string;
    expand: string;
  };
  tools: {
    empty_category: string;
    empty_global: string;
    error_hint: string;
    error_title: string;
    no_results: string;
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
  | "item.drafts"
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
  | "search.close"
  | "search.error_retry"
  | "search.error_title"
  | "search.group_count"
  | "search.loading"
  | "search.no_results"
  | "search.no_results_hint"
  | "search.placeholder"
  | "search.placeholder_hint"
  | "search.results_status"
  | "search.scope_all"
  | "search.scope_label"
  | "search.section_ai"
  | "search.section_featured"
  | "search.section_recent"
  | "search.trigger_label"
  | "search.view_all_in"
  | "search.view_all_tools"
  | "sidebar.collapse"
  | "sidebar.expand"
  | "tools.empty_category"
  | "tools.empty_global"
  | "tools.error_hint"
  | "tools.error_title"
  | "tools.no_results"
  | "tools.retry";

export interface ProfileResource {
  actions: {
    save: string;
    saving: string;
  };
  avatar: {
    alt: string;
    change: string;
    confirm_remove_body: string;
    confirm_remove_cancel: string;
    confirm_remove_confirm: string;
    confirm_remove_title: string;
    constraints: string;
    heading: string;
    remove: string;
    removing: string;
    uploading: string;
  };
  danger_zone: {
    heading: string;
  };
  errors: {
    load_failed: string;
    load_retry: string;
  };
  fields: {
    bio: {
      counter: string;
      label: string;
      placeholder: string;
    };
    display_name: {
      description: string;
      empty: string;
      label: string;
    };
    email: {
      description: string;
      label: string;
      manage_link: string;
    };
    first_name: {
      label: string;
      placeholder: string;
    };
    last_name: {
      label: string;
      placeholder: string;
    };
    timezone: {
      description: string;
      empty: string;
      label: string;
      placeholder: string;
      search_placeholder: string;
    };
  };
  heading: string;
  linked_accounts: {
    description: string;
    open: string;
    title: string;
  };
  subheading: string;
  toasts: {
    avatar_failed: string;
    avatar_invalid_type: string;
    avatar_removed: string;
    avatar_too_large: string;
    avatar_updated: string;
    save_failed: string;
    saved: string;
  };
}

export type ProfileKey =
  | "actions.save"
  | "actions.saving"
  | "avatar.alt"
  | "avatar.change"
  | "avatar.confirm_remove_body"
  | "avatar.confirm_remove_cancel"
  | "avatar.confirm_remove_confirm"
  | "avatar.confirm_remove_title"
  | "avatar.constraints"
  | "avatar.heading"
  | "avatar.remove"
  | "avatar.removing"
  | "avatar.uploading"
  | "danger_zone.heading"
  | "errors.load_failed"
  | "errors.load_retry"
  | "fields.bio.counter"
  | "fields.bio.label"
  | "fields.bio.placeholder"
  | "fields.display_name.description"
  | "fields.display_name.empty"
  | "fields.display_name.label"
  | "fields.email.description"
  | "fields.email.label"
  | "fields.email.manage_link"
  | "fields.first_name.label"
  | "fields.first_name.placeholder"
  | "fields.last_name.label"
  | "fields.last_name.placeholder"
  | "fields.timezone.description"
  | "fields.timezone.empty"
  | "fields.timezone.label"
  | "fields.timezone.placeholder"
  | "fields.timezone.search_placeholder"
  | "heading"
  | "linked_accounts.description"
  | "linked_accounts.open"
  | "linked_accounts.title"
  | "subheading"
  | "toasts.avatar_failed"
  | "toasts.avatar_invalid_type"
  | "toasts.avatar_removed"
  | "toasts.avatar_too_large"
  | "toasts.avatar_updated"
  | "toasts.save_failed"
  | "toasts.saved";

export interface SharingResource {
  actions: {
    close_embed_modal: string;
    copy_link: string;
    copy_link_short: string;
    copy_snippet: string;
    open_embed_modal: string;
    share: string;
  };
  channels: {
    email: string;
    embed_iframe: string;
    facebook: string;
    linkedin: string;
    reddit: string;
    twitter: string;
    whatsapp: string;
  };
  embed_modal: {
    description: string;
    snippet_label: string;
    title: string;
  };
  toast: {
    copied: string;
    copied_snippet: string;
    copy_failed_denied: string;
    copy_failed_no_clipboard: string;
    copy_failed_unknown: string;
  };
}

export type SharingKey =
  | "actions.close_embed_modal"
  | "actions.copy_link"
  | "actions.copy_link_short"
  | "actions.copy_snippet"
  | "actions.open_embed_modal"
  | "actions.share"
  | "channels.email"
  | "channels.embed_iframe"
  | "channels.facebook"
  | "channels.linkedin"
  | "channels.reddit"
  | "channels.twitter"
  | "channels.whatsapp"
  | "embed_modal.description"
  | "embed_modal.snippet_label"
  | "embed_modal.title"
  | "toast.copied"
  | "toast.copied_snippet"
  | "toast.copy_failed_denied"
  | "toast.copy_failed_no_clipboard"
  | "toast.copy_failed_unknown";

export interface ToolsResource {
  base64_decode: {
    bytes: string;
    description: string;
    encoding_hex_chip: string;
    hex_fallback_description: string;
    hex_fallback_title: string;
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  base64_encode: {
    bytes: string;
    description: string;
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
    url_safe_help: string;
    url_safe_label: string;
  };
  case_converter: {
    description: string;
    format_help: string;
    format_label: string;
    format_options: {
      camel: string;
      constant: string;
      kebab: string;
      lower: string;
      sentence: string;
      snake: string;
      title: string;
      upper: string;
    };
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  character_counter: {
    copy_counts: string;
    counts: {
      bytes_utf8: string;
      characters: string;
      characters_no_spaces: string;
    };
    description: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  css_beautify: {
    bytes: string;
    css_help: string;
    css_label: string;
    css_placeholder: string;
    description: string;
    indent_help: string;
    indent_label: string;
    indent_options: {
      "2": string;
      "4": string;
      tab: string;
    };
    rules: string;
    run_cta: string;
    title: string;
  };
  csv_to_json: {
    csv_help: string;
    csv_label: string;
    csv_placeholder: string;
    delimiter_label: string;
    delimiter_options: {
      comma: string;
      pipe: string;
      semicolon: string;
      tab: string;
    };
    description: string;
    has_header_label: string;
    meta: string;
    run_cta: string;
    title: string;
  };
  find_replace: {
    case_sensitive_label: string;
    description: string;
    find_label: string;
    find_placeholder: string;
    help: string;
    regex_label: string;
    replace_label: string;
    replace_placeholder: string;
    replacements_made_one: string;
    replacements_made_other: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  html_beautify: {
    bytes: string;
    description: string;
    html_help: string;
    html_label: string;
    html_placeholder: string;
    indent_help: string;
    indent_label: string;
    indent_options: {
      "2": string;
      "4": string;
      tab: string;
    };
    lines: string;
    run_cta: string;
    title: string;
  };
  html_entities_decode: {
    description: string;
    length: string;
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  html_entities_encode: {
    description: string;
    length: string;
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  js_beautify: {
    brace_style_help: string;
    brace_style_label: string;
    brace_style_options: {
      collapse: string;
      "end-expand": string;
      expand: string;
      none: string;
    };
    bytes: string;
    code_help: string;
    code_label: string;
    code_placeholder: string;
    description: string;
    indent_help: string;
    indent_label: string;
    indent_options: {
      "2": string;
      "4": string;
      tab: string;
    };
    lines: string;
    run_cta: string;
    title: string;
  };
  json_format: {
    description: string;
    indent_help: string;
    indent_label: string;
    indent_options: {
      "2": string;
      "4": string;
      tab: string;
    };
    json_help: string;
    json_label: string;
    json_placeholder: string;
    run_cta: string;
    title: string;
  };
  json_minify: {
    bytes_saved: string;
    description: string;
    json_help: string;
    json_label: string;
    json_placeholder: string;
    run_cta: string;
    title: string;
  };
  json_to_csv: {
    description: string;
    json_help: string;
    json_label: string;
    json_placeholder: string;
    meta: string;
    run_cta: string;
    title: string;
  };
  json_to_yaml: {
    description: string;
    indent_2: string;
    indent_4: string;
    indent_label: string;
    indent_tab: string;
    json_help: string;
    json_label: string;
    json_placeholder: string;
    run_cta: string;
    sort_help: string;
    sort_label: string;
    title: string;
  };
  json_validate: {
    description: string;
    json_help: string;
    json_label: string;
    json_placeholder: string;
    result: {
      invalid_title: string;
      location: string;
      valid_blurb: string;
      valid_title: string;
    };
    run_cta: string;
    title: string;
  };
  jwt_decode: {
    description: string;
    header_heading: string;
    lines_header: string;
    lines_payload: string;
    payload_heading: string;
    run_cta: string;
    signature_label: string;
    title: string;
    token_help: string;
    token_label: string;
    token_placeholder: string;
    unverified_note: {
      description: string;
      title: string;
    };
  };
  lorem_ipsum: {
    count_help: string;
    count_label: string;
    description: string;
    run_cta: string;
    title: string;
    type_help: string;
    type_label: string;
    type_options: {
      paragraphs: string;
      sentences: string;
      words: string;
    };
  };
  markdown_to_html: {
    breaks_help: string;
    breaks_label: string;
    copy_html: string;
    description: string;
    gfm_help: string;
    gfm_label: string;
    length: string;
    preview_heading: string;
    run_cta: string;
    sanitize_help: string;
    sanitize_label: string;
    source_heading: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  md5_hash: {
    bytes: string;
    description: string;
    format_help: string;
    format_label: string;
    format_options: {
      base64: string;
      hex: string;
    };
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
    weak_warning_description: string;
    weak_warning_title: string;
  };
  password_generator: {
    charset_label: string;
    description: string;
    entropy_chip: string;
    hide_cta: string;
    length_help: string;
    length_label: string;
    lowercase_note: string;
    lowercase_only_hint: string;
    run_cta: string;
    show_cta: string;
    title: string;
    toggle_numbers: string;
    toggle_symbols: string;
    toggle_uppercase: string;
  };
  regex_tester: {
    bytes: string;
    count: string;
    count_plural: string;
    description: string;
    flags_chip: string;
    flags_help: string;
    flags_label: string;
    flags_placeholder: string;
    group_undefined: string;
    groups_label: string;
    match_index: string;
    named_label: string;
    no_matches: string;
    regex_help: string;
    regex_label: string;
    regex_placeholder: string;
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  sha1_hash: {
    bytes: string;
    description: string;
    format_help: string;
    format_label: string;
    format_options: {
      base64: string;
      hex: string;
    };
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
    weak_warning_description: string;
    weak_warning_title: string;
  };
  sha256_hash: {
    bytes: string;
    description: string;
    format_help: string;
    format_label: string;
    format_options: {
      base64: string;
      hex: string;
    };
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  sha512_hash: {
    bytes: string;
    description: string;
    format_help: string;
    format_label: string;
    format_options: {
      base64: string;
      hex: string;
    };
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  shell: {
    back_to_category: string;
    controls_heading: string;
    copied: string;
    copy_failed: string;
    copy_output: string;
    duration_ms: string;
    error_not_implemented: string;
    error_unknown: string;
    error_validation: string;
    input_heading: string;
    output_heading: string;
    output_placeholder: string;
    related_heading: string;
    reset: string;
    run_cta: string;
    running_cta: string;
  };
  sql_format: {
    bytes: string;
    description: string;
    dialect_chip: string;
    dialect_help: string;
    dialect_label: string;
    dialect_options: {
      mssql: string;
      mysql: string;
      oracle: string;
      postgres: string;
      sqlite: string;
    };
    indent_help: string;
    indent_label: string;
    indent_options: {
      "2": string;
      "4": string;
      tab: string;
    };
    lines: string;
    run_cta: string;
    sql_help: string;
    sql_label: string;
    sql_placeholder: string;
    title: string;
  };
  text_diff: {
    copy_unified: string;
    description: string;
    help: string;
    summary: {
      additions: string;
      deletions: string;
      unchanged: string;
    };
    text_a_label: string;
    text_a_placeholder: string;
    text_b_label: string;
    text_b_placeholder: string;
    title: string;
  };
  text_to_slug: {
    description: string;
    help: string;
    separator_help: string;
    separator_label: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  url_decode: {
    description: string;
    length: string;
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  url_encode: {
    description: string;
    length: string;
    mode_help: string;
    mode_label: string;
    mode_options: {
      component: string;
      uri: string;
    };
    run_cta: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  uuid_v4_generator: {
    count_chip: string;
    count_help: string;
    count_label: string;
    description: string;
    run_cta: string;
    title: string;
  };
  word_counter: {
    copy_counts: string;
    counts: {
      characters: string;
      characters_no_spaces: string;
      lines: string;
      reading_time_min: string;
      sentences: string;
      words: string;
    };
    description: string;
    text_help: string;
    text_label: string;
    text_placeholder: string;
    title: string;
  };
  yaml_to_json: {
    description: string;
    run_cta: string;
    title: string;
    yaml_help: string;
    yaml_label: string;
    yaml_placeholder: string;
  };
}

export type ToolsKey =
  | "base64_decode.bytes"
  | "base64_decode.description"
  | "base64_decode.encoding_hex_chip"
  | "base64_decode.hex_fallback_description"
  | "base64_decode.hex_fallback_title"
  | "base64_decode.run_cta"
  | "base64_decode.text_help"
  | "base64_decode.text_label"
  | "base64_decode.text_placeholder"
  | "base64_decode.title"
  | "base64_encode.bytes"
  | "base64_encode.description"
  | "base64_encode.run_cta"
  | "base64_encode.text_help"
  | "base64_encode.text_label"
  | "base64_encode.text_placeholder"
  | "base64_encode.title"
  | "base64_encode.url_safe_help"
  | "base64_encode.url_safe_label"
  | "case_converter.description"
  | "case_converter.format_help"
  | "case_converter.format_label"
  | "case_converter.format_options.camel"
  | "case_converter.format_options.constant"
  | "case_converter.format_options.kebab"
  | "case_converter.format_options.lower"
  | "case_converter.format_options.sentence"
  | "case_converter.format_options.snake"
  | "case_converter.format_options.title"
  | "case_converter.format_options.upper"
  | "case_converter.text_label"
  | "case_converter.text_placeholder"
  | "case_converter.title"
  | "character_counter.copy_counts"
  | "character_counter.counts.bytes_utf8"
  | "character_counter.counts.characters"
  | "character_counter.counts.characters_no_spaces"
  | "character_counter.description"
  | "character_counter.text_help"
  | "character_counter.text_label"
  | "character_counter.text_placeholder"
  | "character_counter.title"
  | "css_beautify.bytes"
  | "css_beautify.css_help"
  | "css_beautify.css_label"
  | "css_beautify.css_placeholder"
  | "css_beautify.description"
  | "css_beautify.indent_help"
  | "css_beautify.indent_label"
  | "css_beautify.indent_options.2"
  | "css_beautify.indent_options.4"
  | "css_beautify.indent_options.tab"
  | "css_beautify.rules"
  | "css_beautify.run_cta"
  | "css_beautify.title"
  | "csv_to_json.csv_help"
  | "csv_to_json.csv_label"
  | "csv_to_json.csv_placeholder"
  | "csv_to_json.delimiter_label"
  | "csv_to_json.delimiter_options.comma"
  | "csv_to_json.delimiter_options.pipe"
  | "csv_to_json.delimiter_options.semicolon"
  | "csv_to_json.delimiter_options.tab"
  | "csv_to_json.description"
  | "csv_to_json.has_header_label"
  | "csv_to_json.meta"
  | "csv_to_json.run_cta"
  | "csv_to_json.title"
  | "find_replace.case_sensitive_label"
  | "find_replace.description"
  | "find_replace.find_label"
  | "find_replace.find_placeholder"
  | "find_replace.help"
  | "find_replace.regex_label"
  | "find_replace.replace_label"
  | "find_replace.replace_placeholder"
  | "find_replace.replacements_made_one"
  | "find_replace.replacements_made_other"
  | "find_replace.text_label"
  | "find_replace.text_placeholder"
  | "find_replace.title"
  | "html_beautify.bytes"
  | "html_beautify.description"
  | "html_beautify.html_help"
  | "html_beautify.html_label"
  | "html_beautify.html_placeholder"
  | "html_beautify.indent_help"
  | "html_beautify.indent_label"
  | "html_beautify.indent_options.2"
  | "html_beautify.indent_options.4"
  | "html_beautify.indent_options.tab"
  | "html_beautify.lines"
  | "html_beautify.run_cta"
  | "html_beautify.title"
  | "html_entities_decode.description"
  | "html_entities_decode.length"
  | "html_entities_decode.run_cta"
  | "html_entities_decode.text_help"
  | "html_entities_decode.text_label"
  | "html_entities_decode.text_placeholder"
  | "html_entities_decode.title"
  | "html_entities_encode.description"
  | "html_entities_encode.length"
  | "html_entities_encode.run_cta"
  | "html_entities_encode.text_help"
  | "html_entities_encode.text_label"
  | "html_entities_encode.text_placeholder"
  | "html_entities_encode.title"
  | "js_beautify.brace_style_help"
  | "js_beautify.brace_style_label"
  | "js_beautify.brace_style_options.collapse"
  | "js_beautify.brace_style_options.end-expand"
  | "js_beautify.brace_style_options.expand"
  | "js_beautify.brace_style_options.none"
  | "js_beautify.bytes"
  | "js_beautify.code_help"
  | "js_beautify.code_label"
  | "js_beautify.code_placeholder"
  | "js_beautify.description"
  | "js_beautify.indent_help"
  | "js_beautify.indent_label"
  | "js_beautify.indent_options.2"
  | "js_beautify.indent_options.4"
  | "js_beautify.indent_options.tab"
  | "js_beautify.lines"
  | "js_beautify.run_cta"
  | "js_beautify.title"
  | "json_format.description"
  | "json_format.indent_help"
  | "json_format.indent_label"
  | "json_format.indent_options.2"
  | "json_format.indent_options.4"
  | "json_format.indent_options.tab"
  | "json_format.json_help"
  | "json_format.json_label"
  | "json_format.json_placeholder"
  | "json_format.run_cta"
  | "json_format.title"
  | "json_minify.bytes_saved"
  | "json_minify.description"
  | "json_minify.json_help"
  | "json_minify.json_label"
  | "json_minify.json_placeholder"
  | "json_minify.run_cta"
  | "json_minify.title"
  | "json_to_csv.description"
  | "json_to_csv.json_help"
  | "json_to_csv.json_label"
  | "json_to_csv.json_placeholder"
  | "json_to_csv.meta"
  | "json_to_csv.run_cta"
  | "json_to_csv.title"
  | "json_to_yaml.description"
  | "json_to_yaml.indent_2"
  | "json_to_yaml.indent_4"
  | "json_to_yaml.indent_label"
  | "json_to_yaml.indent_tab"
  | "json_to_yaml.json_help"
  | "json_to_yaml.json_label"
  | "json_to_yaml.json_placeholder"
  | "json_to_yaml.run_cta"
  | "json_to_yaml.sort_help"
  | "json_to_yaml.sort_label"
  | "json_to_yaml.title"
  | "json_validate.description"
  | "json_validate.json_help"
  | "json_validate.json_label"
  | "json_validate.json_placeholder"
  | "json_validate.result.invalid_title"
  | "json_validate.result.location"
  | "json_validate.result.valid_blurb"
  | "json_validate.result.valid_title"
  | "json_validate.run_cta"
  | "json_validate.title"
  | "jwt_decode.description"
  | "jwt_decode.header_heading"
  | "jwt_decode.lines_header"
  | "jwt_decode.lines_payload"
  | "jwt_decode.payload_heading"
  | "jwt_decode.run_cta"
  | "jwt_decode.signature_label"
  | "jwt_decode.title"
  | "jwt_decode.token_help"
  | "jwt_decode.token_label"
  | "jwt_decode.token_placeholder"
  | "jwt_decode.unverified_note.description"
  | "jwt_decode.unverified_note.title"
  | "lorem_ipsum.count_help"
  | "lorem_ipsum.count_label"
  | "lorem_ipsum.description"
  | "lorem_ipsum.run_cta"
  | "lorem_ipsum.title"
  | "lorem_ipsum.type_help"
  | "lorem_ipsum.type_label"
  | "lorem_ipsum.type_options.paragraphs"
  | "lorem_ipsum.type_options.sentences"
  | "lorem_ipsum.type_options.words"
  | "markdown_to_html.breaks_help"
  | "markdown_to_html.breaks_label"
  | "markdown_to_html.copy_html"
  | "markdown_to_html.description"
  | "markdown_to_html.gfm_help"
  | "markdown_to_html.gfm_label"
  | "markdown_to_html.length"
  | "markdown_to_html.preview_heading"
  | "markdown_to_html.run_cta"
  | "markdown_to_html.sanitize_help"
  | "markdown_to_html.sanitize_label"
  | "markdown_to_html.source_heading"
  | "markdown_to_html.text_help"
  | "markdown_to_html.text_label"
  | "markdown_to_html.text_placeholder"
  | "markdown_to_html.title"
  | "md5_hash.bytes"
  | "md5_hash.description"
  | "md5_hash.format_help"
  | "md5_hash.format_label"
  | "md5_hash.format_options.base64"
  | "md5_hash.format_options.hex"
  | "md5_hash.run_cta"
  | "md5_hash.text_help"
  | "md5_hash.text_label"
  | "md5_hash.text_placeholder"
  | "md5_hash.title"
  | "md5_hash.weak_warning_description"
  | "md5_hash.weak_warning_title"
  | "password_generator.charset_label"
  | "password_generator.description"
  | "password_generator.entropy_chip"
  | "password_generator.hide_cta"
  | "password_generator.length_help"
  | "password_generator.length_label"
  | "password_generator.lowercase_note"
  | "password_generator.lowercase_only_hint"
  | "password_generator.run_cta"
  | "password_generator.show_cta"
  | "password_generator.title"
  | "password_generator.toggle_numbers"
  | "password_generator.toggle_symbols"
  | "password_generator.toggle_uppercase"
  | "regex_tester.bytes"
  | "regex_tester.count"
  | "regex_tester.count_plural"
  | "regex_tester.description"
  | "regex_tester.flags_chip"
  | "regex_tester.flags_help"
  | "regex_tester.flags_label"
  | "regex_tester.flags_placeholder"
  | "regex_tester.group_undefined"
  | "regex_tester.groups_label"
  | "regex_tester.match_index"
  | "regex_tester.named_label"
  | "regex_tester.no_matches"
  | "regex_tester.regex_help"
  | "regex_tester.regex_label"
  | "regex_tester.regex_placeholder"
  | "regex_tester.run_cta"
  | "regex_tester.text_help"
  | "regex_tester.text_label"
  | "regex_tester.text_placeholder"
  | "regex_tester.title"
  | "sha1_hash.bytes"
  | "sha1_hash.description"
  | "sha1_hash.format_help"
  | "sha1_hash.format_label"
  | "sha1_hash.format_options.base64"
  | "sha1_hash.format_options.hex"
  | "sha1_hash.run_cta"
  | "sha1_hash.text_help"
  | "sha1_hash.text_label"
  | "sha1_hash.text_placeholder"
  | "sha1_hash.title"
  | "sha1_hash.weak_warning_description"
  | "sha1_hash.weak_warning_title"
  | "sha256_hash.bytes"
  | "sha256_hash.description"
  | "sha256_hash.format_help"
  | "sha256_hash.format_label"
  | "sha256_hash.format_options.base64"
  | "sha256_hash.format_options.hex"
  | "sha256_hash.run_cta"
  | "sha256_hash.text_help"
  | "sha256_hash.text_label"
  | "sha256_hash.text_placeholder"
  | "sha256_hash.title"
  | "sha512_hash.bytes"
  | "sha512_hash.description"
  | "sha512_hash.format_help"
  | "sha512_hash.format_label"
  | "sha512_hash.format_options.base64"
  | "sha512_hash.format_options.hex"
  | "sha512_hash.run_cta"
  | "sha512_hash.text_help"
  | "sha512_hash.text_label"
  | "sha512_hash.text_placeholder"
  | "sha512_hash.title"
  | "shell.back_to_category"
  | "shell.controls_heading"
  | "shell.copied"
  | "shell.copy_failed"
  | "shell.copy_output"
  | "shell.duration_ms"
  | "shell.error_not_implemented"
  | "shell.error_unknown"
  | "shell.error_validation"
  | "shell.input_heading"
  | "shell.output_heading"
  | "shell.output_placeholder"
  | "shell.related_heading"
  | "shell.reset"
  | "shell.run_cta"
  | "shell.running_cta"
  | "sql_format.bytes"
  | "sql_format.description"
  | "sql_format.dialect_chip"
  | "sql_format.dialect_help"
  | "sql_format.dialect_label"
  | "sql_format.dialect_options.mssql"
  | "sql_format.dialect_options.mysql"
  | "sql_format.dialect_options.oracle"
  | "sql_format.dialect_options.postgres"
  | "sql_format.dialect_options.sqlite"
  | "sql_format.indent_help"
  | "sql_format.indent_label"
  | "sql_format.indent_options.2"
  | "sql_format.indent_options.4"
  | "sql_format.indent_options.tab"
  | "sql_format.lines"
  | "sql_format.run_cta"
  | "sql_format.sql_help"
  | "sql_format.sql_label"
  | "sql_format.sql_placeholder"
  | "sql_format.title"
  | "text_diff.copy_unified"
  | "text_diff.description"
  | "text_diff.help"
  | "text_diff.summary.additions"
  | "text_diff.summary.deletions"
  | "text_diff.summary.unchanged"
  | "text_diff.text_a_label"
  | "text_diff.text_a_placeholder"
  | "text_diff.text_b_label"
  | "text_diff.text_b_placeholder"
  | "text_diff.title"
  | "text_to_slug.description"
  | "text_to_slug.help"
  | "text_to_slug.separator_help"
  | "text_to_slug.separator_label"
  | "text_to_slug.text_label"
  | "text_to_slug.text_placeholder"
  | "text_to_slug.title"
  | "url_decode.description"
  | "url_decode.length"
  | "url_decode.run_cta"
  | "url_decode.text_help"
  | "url_decode.text_label"
  | "url_decode.text_placeholder"
  | "url_decode.title"
  | "url_encode.description"
  | "url_encode.length"
  | "url_encode.mode_help"
  | "url_encode.mode_label"
  | "url_encode.mode_options.component"
  | "url_encode.mode_options.uri"
  | "url_encode.run_cta"
  | "url_encode.text_help"
  | "url_encode.text_label"
  | "url_encode.text_placeholder"
  | "url_encode.title"
  | "uuid_v4_generator.count_chip"
  | "uuid_v4_generator.count_help"
  | "uuid_v4_generator.count_label"
  | "uuid_v4_generator.description"
  | "uuid_v4_generator.run_cta"
  | "uuid_v4_generator.title"
  | "word_counter.copy_counts"
  | "word_counter.counts.characters"
  | "word_counter.counts.characters_no_spaces"
  | "word_counter.counts.lines"
  | "word_counter.counts.reading_time_min"
  | "word_counter.counts.sentences"
  | "word_counter.counts.words"
  | "word_counter.description"
  | "word_counter.text_help"
  | "word_counter.text_label"
  | "word_counter.text_placeholder"
  | "word_counter.title"
  | "yaml_to_json.description"
  | "yaml_to_json.run_cta"
  | "yaml_to_json.title"
  | "yaml_to_json.yaml_help"
  | "yaml_to_json.yaml_label"
  | "yaml_to_json.yaml_placeholder";

export type Namespace =
  | "auth"
  | "common"
  | "errors"
  | "integrations.drive"
  | "nav"
  | "profile"
  | "sharing"
  | "tools";

export type TranslationKeyOf<Ns extends Namespace> =
  Ns extends "auth" ? AuthKey :
  Ns extends "common" ? CommonKey :
  Ns extends "errors" ? ErrorsKey :
  Ns extends "integrations.drive" ? IntegrationsDriveKey :
  Ns extends "nav" ? NavKey :
  Ns extends "profile" ? ProfileKey :
  Ns extends "sharing" ? SharingKey :
  Ns extends "tools" ? ToolsKey :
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
 *     integrations.drive: IntegrationsDriveResource;
 *     nav: NavResource;
 *     profile: ProfileResource;
 *     sharing: SharingResource;
 *     tools: ToolsResource;
 *     };
 *   }
 * }
 */

// eof-marker

