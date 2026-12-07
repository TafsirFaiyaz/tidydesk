import type { TidyDeskApi } from '../shared/api'

declare global {
  interface Window {
    tidydesk: TidyDeskApi
  }
}

export {}
