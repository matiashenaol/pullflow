/// <reference types="vite/client" />
import type { PullFlowBridge } from './shared/types';

declare global {
  interface Window {
    pullflow?: PullFlowBridge;
  }
}
