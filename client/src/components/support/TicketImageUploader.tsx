import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { supportService, type TicketImage } from '../../services/supportService';
import { AppIcon } from '../ui/AppIcon';

export interface TicketImageUploaderProps {
  images: TicketImage[];
  onChange: React.Dispatch<React.SetStateAction<TicketImage[]>>;
  uploading: boolean;
  onUploadingChange: (loading: boolean) => void;
  allowMultipleOnEmpty?: boolean;
}

/**
 * Shared image attachment uploader and preview grid for support ticket modals (max 2 images).
 */
export const TicketImageUploader: React.FC<TicketImageUploaderProps> = ({
  images,
  onChange,
  uploading,
  onUploadingChange,
  allowMultipleOnEmpty = false,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (images.length + files.length > 2) {
      toast.error(t('support.maxImagesError', 'You can upload a maximum of 2 images per ticket.'));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    onUploadingChange(true);
    try {
      const newImages: TicketImage[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) {
          toast.error(
            t('support.invalidImageType', 'Only image files (JPEG, PNG, WebP) are allowed.'),
          );
          continue;
        }
        const uploaded = await supportService.uploadImage(file);
        newImages.push(uploaded);
      }
      onChange((prev) => [...prev, ...newImages].slice(0, 2));
    } catch (err: any) {
      console.error('Failed to upload image:', err);
      toast.error(
        err?.response?.data?.message || t('support.uploadFailed', 'Failed to upload image.'),
      );
    } finally {
      onUploadingChange(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="font-label text-body-sm font-semibold text-light-on-surface">
          {t('support.imageUpload', 'Image Upload')}
        </label>
        <span
          className={`font-mono text-label-md font-medium tabular-nums ${
            images.length >= 2 ? 'text-warning' : 'text-light-on-surface-variant'
          }`}
        >
          {images.length} / 2 {t('support.imagesUploaded', 'images attached')}
        </span>
      </div>

      {images.length < 2 && (
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="w-full rounded-lg border-2 border-dashed border-hairline-border bg-light-surface-container-low hover:border-light-primary/60 hover:bg-slate-well p-5 text-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex flex-col items-center gap-1.5"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple={allowMultipleOnEmpty && images.length === 0}
            onChange={handleFileChange}
            className="hidden"
          />
          {uploading ? (
            <>
              <AppIcon
                name="progress_activity"
                size="xl"
                className="animate-spin text-light-primary"
              />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {t('support.uploading', 'Uploading image...')}
              </span>
            </>
          ) : (
            <>
              <AppIcon name="cloud_upload" size="xl" className="text-light-primary" />
              <span className="font-label text-body-sm font-semibold text-light-on-surface">
                {t('support.clickToUpload', 'Click to upload screenshot or image')}
              </span>
              <span className="font-body text-[11px] text-light-on-surface-variant">
                {t('support.imageSpecs', 'PNG, JPG, or WEBP (Max 2 images)')}
              </span>
            </>
          )}
        </button>
      )}

      {images.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {images.map((img, idx) => (
            <div
              key={idx}
              className="rounded-md overflow-hidden border border-hairline-border bg-light-surface-container-low flex flex-col"
            >
              <div className="h-28 bg-slate-950 flex items-center justify-center overflow-hidden">
                <img
                  src={img.url}
                  alt={img.name}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="px-3 py-2 flex items-center justify-between gap-2 bg-light-surface border-t border-hairline-border">
                <span
                  className="font-body text-label-md font-medium text-light-on-surface truncate"
                  title={img.name}
                >
                  {img.name}
                </span>
                <button
                  type="button"
                  onClick={() => onChange((prev) => prev.filter((_, i) => i !== idx))}
                  title={t('common.remove', 'Remove')}
                  aria-label={t('common.remove', 'Remove')}
                  className="ui-action-well-rose !w-7 !h-7 shrink-0"
                >
                  <AppIcon name="delete" size="sm" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
