import { useState, useEffect, useCallback, useRef } from 'react';
import { PwaContext } from './usePwa';
import PwaInstallModal from '../components/PwaInstallModal';

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
      window.navigator?.standalone === true
  );
}

function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  return { isIOS, isAndroid };
}

export function PwaProvider({ children }) {
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [{ isIOS, isAndroid }] = useState(detectPlatform);
  const [canPromptNative, setCanPromptNative] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const deferredPromptRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      deferredPromptRef.current = e;
      setCanPromptNative(true);
    };

    const handleAppInstalled = () => {
      deferredPromptRef.current = null;
      setCanPromptNative(false);
      setIsStandalone(true);
      setInstallModalOpen(false);
    };

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = (e) => {
      if (e.matches) {
        setIsStandalone(true);
        setInstallModalOpen(false);
      } else {
        setIsStandalone(detectStandalone());
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const openInstallModal = useCallback(() => {
    setInstallModalOpen(true);
  }, []);

  const closeInstallModal = useCallback(() => {
    setInstallModalOpen(false);
  }, []);

  const triggerInstall = useCallback(async () => {
    const promptEvent = deferredPromptRef.current;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        deferredPromptRef.current = null;
        setCanPromptNative(false);
        if (choice?.outcome === 'accepted') {
          setInstallModalOpen(false);
          return true;
        }
        return false;
      } catch {
        deferredPromptRef.current = null;
        setCanPromptNative(false);
      }
    }
    setInstallModalOpen(true);
    return false;
  }, []);

  return (
    <PwaContext.Provider
      value={{
        isStandalone,
        isIOS,
        isAndroid,
        canPromptNative,
        installModalOpen,
        openInstallModal,
        closeInstallModal,
        triggerInstall,
      }}
    >
      {children}
      <PwaInstallModal
        open={installModalOpen}
        onClose={closeInstallModal}
        isStandalone={isStandalone}
        isIOS={isIOS}
        isAndroid={isAndroid}
        canPromptNative={canPromptNative}
        onPromptNative={triggerInstall}
      />
    </PwaContext.Provider>
  );
}
