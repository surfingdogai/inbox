/**
 * @surfingdog/core — domain model, state machines, rules engine, receipts.
 * Web-standard APIs only; runtimes plug in through @surfingdog/platform.
 */

// Trades and projects (spec 0.12, ADR-039).
// Restaurants, takeaways, bakeries and cafés (spec 0.12, ADR-040).
export type {
  AllergenEntry,
  AllergenInfo,
  AreaCheck,
  AreaSummary,
  AttachmentRef,
  AttachmentType,
  CatalogueItem,
  CataloguePage,
  CheckAreaInput,
  CheckAreaOutput,
  DatedPolicy,
  DietaryTag,
  DoorElsewhere,
  Fulfil,
  FulfilMethod,
  GetMenuInput,
  GetMenuOutput,
  Job,
  JobUrgency,
  KitchenHold,
  KitchenMark,
  KitchenProfile,
  LineBrief,
  LineOption,
  ListOrderSlotsInput,
  ListOrderSlotsOutput,
  Manifest,
  MenuItemView,
  OrderProgress,
  PaymentSchedule,
  PaymentTerms,
  PingCatalogue,
  PingCatalogueAnswer,
  Policy,
  PolicyFee,
  PostalPrefix,
  TableRules,
  Tip,
  TradeQuote,
  WorkProfile,
} from "@surfingdog/spec";
// Catalogue version 2, as a reader takes it: for checking what this inbox serves (ADR-047).
export {
  ALLERGEN_CLAIMS,
  ALLERGEN_CODES,
  ALLERGENS_VOCABULARY,
  AREA_BANDS_KM,
  ATTACHMENT_LIMITS,
  ATTACHMENT_TYPES,
  allergenInfoSchema,
  allergenLabel,
  areaCheckSchema,
  areaSummarySchema,
  attachmentRefSchema,
  CARD_BRANDS,
  CATALOGUE_ITEMS_MAX,
  CATALOGUE_PAGE_MAX,
  CATALOGUE_SIGNATURE_HEADER,
  cataloguePageV2Schema,
  cataloguePoliciesSchema,
  checkAreaInputSchema,
  checkAreaOutputSchema,
  currencyCodeProblem,
  DIETARY_TAGS,
  DOOR_PLATFORM_GROUPS,
  DOOR_PLATFORMS,
  datedPolicySchema,
  decimalOf,
  discoverySnippets,
  doorPlace,
  doorPlatform,
  expandAllergens,
  fillStayTemplate,
  fulfilSchema,
  getMenuInputSchema,
  getMenuOutputSchema,
  gtinDisplay,
  ISO_4217_FUNDS,
  ISO_4217_MINOR_UNITS,
  isAllergenCode,
  isPaymentToken,
  JURISDICTIONS,
  jobSchema,
  jurisdictionOf,
  KITCHEN_HOLDS,
  kitchenProfileSchema,
  listOrderSlotsInputSchema,
  listOrderSlotsOutputSchema,
  MANIFEST_PATH,
  mandatoryAllergens,
  manifestSchema,
  minorUnits,
  normaliseGtin,
  orderProgressSchema,
  PAY_TO_METHODS,
  PAYMENT_TOKENS,
  PAYMENTS_VOCABULARY,
  type PayTo,
  parseDecimal,
  paymentLabel,
  paymentScheduleSchema,
  paymentTermsSchema,
  paymentToken,
  postalPrefixSchema,
  publishedPayments,
  readCatalogueItemV2,
  readCataloguePolicies,
  readDoorsElsewhere,
  readPayTo,
  STRIPE_PAY_CURRENCIES,
  shareOf,
  stripePayRecipient,
  tableRulesSchema,
  tradeQuoteSchema,
  WEEKDAYS,
  workProfileSchema,
} from "@surfingdog/spec";
export * from "./access/index";
export * from "./answers/index";
export * from "./area/index";
export * from "./attachments/index";
export * from "./capabilities/index";
export * from "./catalogue/index";
export * from "./connectors/index";
export * from "./customer/index";
export { createDb, type Db, type Orm, schema } from "./db";
export * from "./domain/types";
export * from "./email/index";
export * from "./feeds/parse";
export { CUSTOMER_FORBIDDEN_WORDS, customerCopyProblems, customerWordsIn } from "./i18n/customer-words";
export * from "./identity/index";
export { isUlid, randomToken, ulid } from "./ids";
export * from "./jobs/index";
export * from "./kitchen/index";
export * from "./look/index";
export * from "./machine/machine";
export * from "./machine/outcomes";
export * from "./machine/tables";
export { buildManifest } from "./manifest";
export * from "./menu/index";
export type { FloorKind, FloorView } from "./negotiation/catalogue";
export {
  amendmentsSendable,
  itemAmended,
  RECEIPT_AMENDMENTS_ISSUED_SQL,
  RECEIPT_NOT_AMENDED_SQL,
} from "./negotiation/changes";
export type { DraftView, StaleReason } from "./negotiation/drafts";
export {
  BREACHES,
  type Breach,
  checkAccept,
  checkOffer,
  effectiveFloor,
  type LimitLine,
} from "./negotiation/limits";
export {
  legacyOfferId,
  OFFER_STATUSES,
  type OfferRow,
  type OfferSide,
  type OfferStatus,
  type OfferView,
  offerRows,
  offerView,
  REASON_CODES,
  type ReasonCode,
} from "./negotiation/offers";
export {
  MAX_REWARDS,
  type Reward,
  rewardConditionProblem,
  rewardFor,
  rewardPrice,
  rewardProblems,
  rewardsOf,
  type Standing,
} from "./negotiation/rewards";
export * from "./network/index";
export * from "./phones/index";
export * from "./policy/index";
export * from "./property/index";
export * from "./protocol/index";
export * from "./receipts/index";
export * from "./rules/index";
export { MIGRATIONS } from "./schema/migrations.generated";
export {
  createSecretBox,
  type MacPurpose,
  parseSecretKeys,
  requireSecretBox,
  type SecretBox,
  type SecretPurpose,
} from "./secrets/box";
export { mergeSettings } from "./settings/merge";
export { settingsPayments, settingsPayTo, stripePayOf } from "./settings/payments";
export {
  type HostHome,
  type HostPolicy,
  hostPolicyFor,
  joinPatch,
  SET_BY_HOST,
  type SettingsPatch,
} from "./settings/policy";
export * from "./settings/schema";
export * from "./spam/index";
export * from "./stays/index";
export * from "./trades/index";
export { canonicalNetworkOrigin } from "./util/hosts";
export {
  canonicalLanguages,
  currencyProblem,
  isHundredthsCurrency,
  isMoneyCurrency,
  isWholeUnitCurrency,
} from "./util/locale";
export { formatMinor, moneyText, servicePriceText } from "./util/money";
export { crc32, type ZipFile, zip } from "./util/zip";
export {
  addDays as addLocalDays,
  dateIn,
  daysBetween,
  instantOf,
  isLocalDate,
  isoIn,
  isoWeekday,
} from "./util/zoned";
export { USER_AGENT, VERSION } from "./version";
export * from "./write/index";
