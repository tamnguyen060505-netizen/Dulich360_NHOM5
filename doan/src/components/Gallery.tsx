/**
 * Photo and video gallery with accessible focus-managed lightbox navigation.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { proxyAssetUrl } from "../engine/cube";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { getUiText } from "../tour/i18n";
import type { GalleryAlbum, Scene } from "../tour/types";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ExternalLinkIcon,
} from "./Icons";

interface GalleryProps {
  albums: GalleryAlbum[];
  scene: Scene | null;
  site: string;
  language?: string;
  onClose: () => void;
}

export function Gallery({
  albums,
  scene,
  site,
  language = "vn",
  onClose,
}: GalleryProps) {
  const t = getUiText(language);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement | null>(null);

  const album = useMemo(
    () => albums.find((a) => a.id === albumId) ?? null,
    [albums, albumId],
  );

  const lightboxItem =
    album && lightboxIndex !== null ? album.items[lightboxIndex] ?? null : null;
  const lightboxSrc = lightboxItem
    ? proxyAssetUrl(lightboxItem.file ?? lightboxItem.thumbnail)
    : null;
  const lightboxOpen = Boolean(lightboxItem && lightboxSrc);

  const dialogRef = useDialogFocus(!lightboxOpen);
  const lightboxRef = useDialogFocus(lightboxOpen);

  useEffect(() => {
    if (lightboxOpen) {
      lightboxCloseRef.current?.focus();
    }
  }, [lightboxOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (lightboxIndex !== null) setLightboxIndex(null);
        else onClose();
        return;
      }
      if (lightboxIndex !== null && album && album.items.length > 1) {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          setLightboxIndex(
            (idx) => ((idx ?? 0) - 1 + album.items.length) % album.items.length,
          );
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          setLightboxIndex((idx) => ((idx ?? 0) + 1) % album.items.length);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, album, onClose]);

  const sceneVideos = scene?.videos ?? [];

  return (
    <div
      ref={dialogRef}
      className="modal modal--gallery"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal__panel">
        <header className="modal__head">
          <h2 id="gallery-modal-title">{t.galleryTitle}</h2>
          <button
            type="button"
            className="modal__close"
            onClick={onClose}
            aria-label={t.galleryClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="gallery">
          {!album && (
            <div className="gallery__albums">
              {sceneVideos.length > 0 && (
                <section className="gallery__section">
                  <h3>{t.gallerySceneVideos}</h3>
                  <div className="gallery__videos">
                    {sceneVideos.map((video) => {
                      const thumb = proxyAssetUrl(video.thumbnail);
                      const href = safeHttpUrl(video.url, site);
                      if (!href) return null;
                      return (
                        <a
                          key={video.id}
                          className="gallery__video"
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {thumb && (
                            <img
                              src={thumb}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                          )}
                          <span className="gallery__video-title">
                            {video.label}
                            <ExternalLinkIcon size={12} />
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="gallery__section">
                <h3>{t.galleryAlbums(albums.length)}</h3>
                {albums.length === 0 && (
                  <p className="gallery__empty">{t.galleryEmpty}</p>
                )}
                <div className="gallery__grid">
                  {albums.map((item) => {
                    const thumb = proxyAssetUrl(item.items[0]?.thumbnail);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="gallery__card"
                        onClick={() => setAlbumId(item.id)}
                      >
                        {thumb && (
                          <img
                            src={thumb}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        )}
                        <span>{item.label}</span>
                        <small>{t.galleryPhotosCount(item.items.length)}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {album && (
            <>
              <button
                type="button"
                className="gallery__back"
                onClick={() => {
                  setAlbumId(null);
                  setLightboxIndex(null);
                }}
              >
                <ArrowLeftIcon size={15} />
                <span>
                  {album.parent ? `${album.parent} / ` : ""}
                  {album.label}
                </span>
              </button>
              <div className="gallery__grid gallery__grid--photos">
                {album.items.map((item, idx) => {
                  const thumb = proxyAssetUrl(item.thumbnail);
                  const full = proxyAssetUrl(item.file ?? item.thumbnail);
                  const photoLabel = item.label || `${album.label} #${idx + 1}`;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="gallery__photo"
                      aria-label={photoLabel}
                      disabled={!full}
                      onClick={() => {
                        if (full) setLightboxIndex(idx);
                      }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={photoLabel}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span className="gallery__photo-fallback">
                          {photoLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {lightboxOpen && lightboxItem && lightboxSrc && album && lightboxIndex !== null && (
        <div
          ref={lightboxRef}
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.label || t.galleryCloseLightbox}
          onClick={(event) => {
            if (event.target === event.currentTarget) setLightboxIndex(null);
          }}
        >
          <button
            ref={lightboxCloseRef}
            type="button"
            className="lightbox__close"
            onClick={() => setLightboxIndex(null)}
            aria-label={t.galleryCloseLightbox}
          >
            <CloseIcon size={18} />
          </button>

          {album.items.length > 1 && (
            <button
              type="button"
              className="lightbox__nav lightbox__nav--prev"
              onClick={() =>
                setLightboxIndex(
                  (lightboxIndex - 1 + album.items.length) % album.items.length,
                )
              }
              aria-label={t.galleryPrevPhoto}
            >
              <ChevronLeftIcon size={22} />
            </button>
          )}

          <figure className="lightbox__figure">
            <img
              src={lightboxSrc}
              alt={lightboxItem.label || album.label}
            />
            <figcaption className="lightbox__caption">
              <span>{lightboxItem.label || album.label}</span>
              <span className="lightbox__counter">
                {lightboxIndex + 1} / {album.items.length}
              </span>
            </figcaption>
          </figure>

          {album.items.length > 1 && (
            <button
              type="button"
              className="lightbox__nav lightbox__nav--next"
              onClick={() =>
                setLightboxIndex((lightboxIndex + 1) % album.items.length)
              }
              aria-label={t.galleryNextPhoto}
            >
              <ChevronRightIcon size={22} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function safeHttpUrl(value: string | null, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export default Gallery;
