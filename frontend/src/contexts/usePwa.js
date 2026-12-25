import { createContext, useContext } from 'react';

export const PwaContext = createContext({
  isStandalone: false,
  isIOS: false,
  isAndroid: false,
  canPromptNative: false,
  installModalOpen: false,
  openInstallModal: () => {},
  closeInstallModal: () => {},
  triggerInstall: async () => false,
});

export function usePwa() {
  return useContext(PwaContext);
}
