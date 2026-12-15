import { stage, element } from './shared.js';

export function setupPip(switchHost, closePanel) {
  const pipApi = window.documentPictureInPicture;
  const pipButton = element('pip');
  const pipPlaceholder = element('pip-placeholder');
  let pipWindow;

  function updatePipButton() {
    const label = pipWindow ? 'Close Picture-in-Picture' : 'Open Picture-in-Picture';
    pipButton.title = label;
    pipButton.setAttribute('aria-label', label);
  }

  pipButton.hidden = !pipApi;
  element('pip-return').addEventListener('click', () => pipWindow?.close());
  pipButton.addEventListener('click', async () => {
    if (pipWindow) {
      pipWindow.close();
      return;
    }
    pipButton.disabled = true;
    element('pip-error').textContent = '';
    try {
      const host = await pipApi.requestWindow({ width: 550, height: 390 });
      pipWindow = host;
      host.addEventListener('pagehide', () => {
        pipPlaceholder.before(stage);
        pipPlaceholder.hidden = true;
        pipWindow = null;
        updatePipButton();
        switchHost(window);
        pipButton.focus();
      }, { once: true });
      host.document.title = document.title;
      host.document.head.append(document.querySelector('style').cloneNode(true));
      host.document.body.classList.add('pip-window');
      closePanel();
      host.document.body.append(stage);
      pipPlaceholder.hidden = false;
      updatePipButton();
      switchHost(host);
    } catch {
      pipWindow?.close();
      element('pip-error').textContent = 'Could not open Picture-in-Picture.';
    } finally {
      pipButton.disabled = false;
    }
  });
}
