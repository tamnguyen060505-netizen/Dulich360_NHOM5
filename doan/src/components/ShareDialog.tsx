/**
 * Share dialog with local QR encoder, QR PNG download, Web Share API, and
 * clean clipboard feedback.
 */
import { useEffect, useRef, useState } from "react";
import { encodeQr } from "../engine/qr";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { getSceneLabel, getUiText } from "../tour/i18n";
import type { Scene } from "../tour/types";
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ShareIcon,
} from "./Icons";

interface ShareProps {
  scene: Scene | null;
  url: string;
  language?: string;
  onClose: () => void;
}

function drawQr(canvas: HTMLCanvasElement, text: string): boolean {
  const qr = encodeQr(text);
  if (!qr) return false;

  const scale = 6;
  const quiet = 4;
  const pixels = (qr.size + quiet * 2) * scale;

  canvas.width = pixels;
  canvas.height = pixels;

  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, pixels, pixels);
  ctx.fillStyle = "#090e18";

  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (!qr.modules[y][x]) continue;
      ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }
  return true;
}

export function ShareDialog({
  scene,
  url,
  language = "vn",
  onClose,
}: ShareProps) {
  const dialogRef = useDialogFocus();
  const t = getUiText(language);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setQrFailed(!drawQr(canvas, url));
  }, [url]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [onClose]);

  const shareLinks = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    whatsapp: `https://api.whatsapp.com/send?text=${encodeURIComponent(url)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}`,
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setCopyFailed(false);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({
        title: scene ? getSceneLabel(scene, language) : t.brandTitle,
        url,
      });
    } catch {
      // User cancelled share sheet.
    }
  };

  const downloadQr = () => {
    const canvas = canvasRef.current;
    if (!canvas || qrFailed) return;
    const safeName = (scene?.name ?? "hcmc3d")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || "hcmc3d";
    const link = document.createElement("a");
    link.download = `${safeName}-qr.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  return (
    <div
      ref={dialogRef}
      className="modal modal--share"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal__panel modal__panel--narrow">
        <header className="modal__head">
          <h2 id="share-modal-title">{t.shareTitle}</h2>
          <button
            type="button"
            className="modal__close"
            onClick={onClose}
            aria-label={t.shareClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="share">
          {scene && (
            <p className="share__scene-name">
              {getSceneLabel(scene, language)}
            </p>
          )}
          <canvas
            ref={canvasRef}
            className="share__qr"
            aria-label={t.shareTitle}
          />
          {qrFailed && <p className="share__note">{t.shareQrFailed}</p>}

          {copyFailed && (
            <p className="share__note" role="status">
              {t.shareCopyFailed}
            </p>
          )}

          <label className="share__field">
            <span className="visually-hidden">{t.shareLinkLabel}</span>
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>

          <div className="share__actions">
            <button
              type="button"
              className={`chip ${copied ? "chip--on" : "chip--primary"}`}
              onClick={copy}
            >
              {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
              <span>{copied ? t.shareCopied : t.shareCopy}</span>
            </button>
            {canNativeShare && (
              <button type="button" className="chip" onClick={nativeShare}>
                <ShareIcon size={15} />
                <span>{t.shareNative}</span>
              </button>
            )}
            {!qrFailed && (
              <button type="button" className="chip" onClick={downloadQr}>
                <DownloadIcon size={15} />
                <span>{t.shareDownloadQr}</span>
              </button>
            )}
          </div>

          <div className="share__social">
            <a
              className="chip chip--subtle"
              href={shareLinks.facebook}
              target="_blank"
              rel="noopener noreferrer"
            >
              Facebook
            </a>
            <a
              className="chip chip--subtle"
              href={shareLinks.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>
            <a
              className="chip chip--subtle"
              href={shareLinks.telegram}
              target="_blank"
              rel="noopener noreferrer"
            >
              Telegram
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ShareDialog;
