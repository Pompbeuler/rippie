import type { RippieApi } from '../shared/types';

declare global {
  interface Window {
    rippie: RippieApi;
  }
}

export {};
