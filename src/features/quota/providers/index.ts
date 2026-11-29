/**
 * 额度提供商适配器 = 数据层（data.ts，React-free）+ 渲染体（*QuotaBody.tsx）。
 *
 * 页面侧以擦除泛型的 QuotaAdapter 视图统一消费（与 AuthFileQuotaSection 的
 * 窄接口 cast 同一模式）；具体状态类型由各 data.ts 的强类型导出承载。
 */

import type { ComponentType } from 'react';
import type { TFunction } from 'i18next';
import { useQuotaStore } from '@/stores';
import type { AuthFileItem, QuotaFailure } from '@/types';
import { requireSignedIn } from '@/utils/quota/errors';
import { getQuotaAttentionReason, type QuotaAttentionReason } from '../logic';
import type { QuotaBodyProps } from '../types';
import type { QuotaProviderType, QuotaStore } from './types';
import { ANTIGRAVITY_CONFIG } from './antigravity/data';
import { AntigravityQuotaBody } from './antigravity/AntigravityQuotaBody';
import { CLAUDE_CONFIG } from './claude/data';
import { ClaudeQuotaBody } from './claude/ClaudeQuotaBody';
import { DEVIN_CONFIG } from './devin/data';
import { DevinQuotaBody } from './devin/DevinQuotaBody';
import { CODEX_CONFIG } from './codex/data';
import { CodexQuotaBody } from './codex/CodexQuotaBody';
import { META_CONFIG } from './meta/data';
import { MetaQuotaBody } from './meta/MetaQuotaBody';
import { KIMI_CONFIG } from './kimi/data';
import { KimiQuotaBody } from './kimi/KimiQuotaBody';
import { PLUGIN_CONFIG } from './plugin/data';
import { PluginQuotaBody } from './plugin/PluginQuotaBody';
import { XAI_CONFIG } from './xai/data';
import { XaiQuotaBody } from './xai/XaiQuotaBody';

/** 所有 provider 额度状态的公共骨架（各 *QuotaState 的结构子集）。 */
export interface QuotaCardState {
  status: 'idle' | 'loading' | 'success' | 'error';
  error?: string;
  errorStatus?: number;
  failure?: QuotaFailure;
  /** Keeps the row in its section while a fresh result is pending. */
  attentionDuringLoad?: QuotaAttentionReason;
}

export interface QuotaAdapter {
  type: QuotaProviderType;
  i18nPrefix: string;
  filterFn: (file: AuthFileItem) => boolean;
  fetchQuota: (file: AuthFileItem, t: TFunction) => Promise<unknown>;
  enrichQuota?: (file: AuthFileItem, data: unknown, t: TFunction) => Promise<unknown>;
  resetQuota?: (file: AuthFileItem, t: TFunction) => Promise<unknown>;
  canResetQuota?: (quota: QuotaCardState) => boolean;
  storeSelector: (state: QuotaStore) => Record<string, QuotaCardState>;
  storeSetter: keyof QuotaStore;
  buildLoadingState: () => QuotaCardState;
  buildSuccessState: (data: unknown) => QuotaCardState;
  buildErrorState: (message: string, status?: number, failure?: QuotaFailure) => QuotaCardState;
  Body: ComponentType<QuotaBodyProps<QuotaCardState>>;
}

/** Every adapter skips the provider call when the proxy already knows the sign-in is dead. */
const guarded = <T extends { fetchQuota: QuotaAdapter['fetchQuota'] }>(config: T): T => ({
  ...config,
  fetchQuota: requireSignedIn(config.fetchQuota),
});

export const QUOTA_ADAPTERS: Record<QuotaProviderType, QuotaAdapter> = {
  antigravity: {
    ...guarded(ANTIGRAVITY_CONFIG),
    Body: AntigravityQuotaBody,
  } as unknown as QuotaAdapter,
  claude: { ...guarded(CLAUDE_CONFIG), Body: ClaudeQuotaBody } as unknown as QuotaAdapter,
  codex: { ...guarded(CODEX_CONFIG), Body: CodexQuotaBody } as unknown as QuotaAdapter,
  devin: { ...guarded(DEVIN_CONFIG), Body: DevinQuotaBody } as unknown as QuotaAdapter,
  kimi: { ...guarded(KIMI_CONFIG), Body: KimiQuotaBody } as unknown as QuotaAdapter,
  meta: { ...guarded(META_CONFIG), Body: MetaQuotaBody } as unknown as QuotaAdapter,
  plugin: { ...guarded(PLUGIN_CONFIG), Body: PluginQuotaBody } as unknown as QuotaAdapter,
  xai: { ...guarded(XAI_CONFIG), Body: XaiQuotaBody } as unknown as QuotaAdapter,
};

export type QuotaMapUpdater = (
  updater: (prev: Record<string, QuotaCardState>) => Record<string, QuotaCardState>
) => void;

/** 取 adapter 对应的 store setter（getState 直读，不建立订阅）。 */
export const getQuotaSetter = (adapter: QuotaAdapter): QuotaMapUpdater =>
  useQuotaStore.getState()[adapter.storeSetter] as unknown as QuotaMapUpdater;

/** 取 adapter 对应的额度缓存快照（getState 直读，不建立订阅）。 */
export const getQuotaMap = (adapter: QuotaAdapter): Record<string, QuotaCardState> =>
  adapter.storeSelector(useQuotaStore.getState() as unknown as QuotaStore);

export function buildQuotaLoadingState(
  adapter: QuotaAdapter,
  file: AuthFileItem,
  previous?: QuotaCardState
): QuotaCardState {
  return {
    ...adapter.buildLoadingState(),
    attentionDuringLoad: getQuotaAttentionReason({ file, type: adapter.type }, previous),
  };
}
