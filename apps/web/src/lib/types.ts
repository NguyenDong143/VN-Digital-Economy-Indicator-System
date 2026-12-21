export type UserRole = "LAB_ADMIN" | "PROVINCE_USER";
export type PeriodType = "YEAR" | "QUARTER";
export type TaxInputMode = "DIRECT_TAX" | "TARGET_GRDP";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  province_code: string | null;
  province_name: string | null;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface ProvinceOption {
  code: string;
  name: string;
  is_national: boolean;
  has_data: boolean;
}

export interface SectorMetric {
  code: string;
  name: string;
  is_core_ict: boolean;
  go_t: string;
  va_t: string;
  go_kts: string;
  kts_in_sector_go: string;
  kts_structure_share: string;
}

export interface MacroSummary {
  total_go: string;
  total_go_prev: string | null;
  go_growth_yoy: string | null;
  grdp: string;
  grdp_prev: string | null;
  grdp_growth_yoy: string | null;
  va_to_go_ratio: string | null;
  va_to_go_ratio_prev: string | null;
  product_tax: string;
}

export interface KtsSummary {
  computable: boolean;
  go_kts_core: string;
  go_kts_spillover: string;
  go_kts_total: string;
  share_in_go_core: string | null;
  share_in_go_spillover: string | null;
  share_in_go_total: string | null;
  scale_to_grdp_core: string | null;
  scale_to_grdp_spillover: string | null;
  scale_to_grdp_total: string | null;
}

export interface Rankings {
  top5_go: SectorMetric[];
  top5_kts_structure: SectorMetric[];
  top5_digitalization_non_ict: SectorMetric[];
}

export interface ProvinceDashboardItem {
  province_code: string;
  province_name: string;
  is_national: boolean;
  macro: MacroSummary;
  kts: KtsSummary;
  rankings: Rankings;
  sectors: SectorMetric[];
  warnings: string[];
}

export interface NationalQuarterSlice {
  label: string;
  period_type: PeriodType;
  year: number;
  quarter: number;
  is_forecast: boolean;
  macro: MacroSummary;
  kts: KtsSummary;
}

export interface NationalDashboardResponse {
  period_type: PeriodType;
  year: number;
  quarter: number;
  is_forecast: boolean;
  available_years?: number[];
  selected: ProvinceDashboardItem;
  quarters: NationalQuarterSlice[];
  quarters_prev: NationalQuarterSlice[];
  annual: NationalQuarterSlice | null;
  quarterly_series: NationalQuarterSlice[];
}

export interface DashboardCompareResponse {
  period_type: PeriodType;
  year: number;
  quarter: number;
  base: ProvinceDashboardItem;
  targets: ProvinceDashboardItem[];
}

export interface TimeseriesPoint {
  label: string;
  year: number;
  quarter: number;
  total_go: string;
  grdp: string;
  go_growth_yoy: string | null;
  grdp_growth_yoy: string | null;
  va_to_go_ratio: string | null;
  go_kts_total: string;
  share_in_go_total: string | null;
  scale_to_grdp_total: string | null;
}

export interface ProvinceTimeseries {
  province_code: string;
  province_name: string;
  is_national: boolean;
  points: TimeseriesPoint[];
}

export interface DashboardTimeseriesResponse {
  period_type: PeriodType;
  series: ProvinceTimeseries[];
}

export interface SectorInputRow {
  sector_code: string;
  sector_name: string;
  is_core_ict: boolean;
  go_value: string | null;
  va_value: string | null;
}

export interface ProvinceInputResponse {
  province_code: string;
  province_name: string;
  period_type: PeriodType;
  year: number;
  quarter: number;
  sectors: SectorInputRow[];
  product_tax: string | null;
  total_go: string;
  total_sector_va: string;
  grdp_total: string;
  has_prev_period_data: boolean;
  prev_period_label: string;
  warnings: string[];
}

export interface ExcelImportPreviewResponse {
  province_code: string;
  period_type: PeriodType;
  year: number;
  quarter: number;
  committed: boolean;
  sectors: SectorInputRow[];
  product_tax: string | null;
  total_go: string;
  total_sector_va: string;
  grdp_total: string;
  errors: string[];
  warnings: string[];
}

export interface DtiProvinceRow {
  province_code: string;
  province_name: string;
  dti_value: string | null;
  beta_calculated: string | null;
}

export interface DtiBetaYearResponse {
  year: number;
  dti_vn_average: string | null;
  beta_vn_input: string | null;
  provinces: DtiProvinceRow[];
}

export interface IctProvinceSectorRow {
  sector_code: string;
  sector_name: string;
  is_core_ict: boolean;
  ict_national_rate: string | null;
  conversion_factor: string | null;
  ict_province_rate: string | null;
}

export interface IctSpendingYearResponse {
  year: number;
  province_code: string;
  province_name: string;
  rows: IctProvinceSectorRow[];
}

export interface SectorOut {
  id: number;
  code: string;
  name: string;
  is_core_ict: boolean;
  display_order: number;
  is_active: boolean;
}

export interface ForecastQuarterPreview {
  quarter: number;
  sectors: SectorInputRow[];
  product_tax: string | null;
  total_go: string;
  total_sector_va: string;
  grdp_total: string;
  existing_filled_cells: number;
  cells_to_fill: number;
  cells_to_overwrite: number;
  preserved_cells: number;
}

export interface AutoForecastResponse {
  status: string;
  message: string;
  year: number;
  committed: boolean;
  overwrite_existing: boolean;
  q3: ForecastQuarterPreview;
  q4: ForecastQuarterPreview;
}

export interface AdminProvinceOption {
  code: string;
  name: string;
  is_national: boolean;
}

export interface AdminUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  province_code: string | null;
  province_name: string | null;
  is_active: boolean;
}

export interface AdminUsersListResponse {
  users: AdminUser[];
  provinces: AdminProvinceOption[];
}
