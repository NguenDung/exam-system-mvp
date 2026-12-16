import { useRef, useState } from 'react';
import { uploadAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import QuestionMediaView from './QuestionMediaView';
import Spinner from './Spinner';

const ACCEPT_MEDIA = 'image/jpeg,image/png,image/webp,image/gif,audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a';

export default function QuestionMediaUploader({ mediaUrl, mediaType, onChange, disabled = false }) {
  const { tr } = useLanguage();
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;

    const isAudio =
      file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a)$/i.test(file.name);
    const maxBytes = isAudio ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(
        isAudio
          ? tr('File âm thanh vượt quá giới hạn 15 MB.', 'Audio file exceeds the 15 MB limit.')
          : tr('Hình ảnh vượt quá giới hạn 5 MB.', 'Image exceeds the 5 MB limit.')
      );
      return;
    }

    setUploading(true);
    setError('');
    try {
      const { data } = await uploadAPI.uploadFile(file, 'question_media');
      onChange({
        media_url: data.url || '',
        media_type: data.media_type || (isAudio ? 'audio' : 'image'),
      });
    } catch (err) {
      setError(
        err.response?.data?.error ||
          tr('Tải tệp đính kèm thất bại. Kiểm tra định dạng JPG/PNG/WEBP/GIF hoặc MP3/WAV/OGG/M4A.', 'Upload failed. Check supported image or audio formats.')
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="label mb-0">
          {tr('Hình minh họa / Âm thanh nghe (tùy chọn)', 'Illustration / Audio Clip (optional)')}
        </label>
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_MEDIA}
            onChange={handleFileChange}
            disabled={disabled || uploading}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="btn-secondary btn-sm text-xs"
          >
            {uploading ? <Spinner size="sm" /> : null}
            {mediaUrl
              ? tr('Thay ảnh / audio', 'Replace media')
              : tr('Tải ảnh (≤5MB) / Audio (≤15MB)', 'Upload Image (≤5MB) / Audio (≤15MB)')}
          </button>
          {mediaUrl && (
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => {
                setError('');
                onChange({ media_url: '', media_type: '' });
              }}
              className="btn-secondary btn-sm text-xs text-rose-600 dark:text-rose-400"
            >
              {tr('Gỡ đính kèm', 'Remove')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {mediaUrl && (
        <div className="pt-1">
          <QuestionMediaView mediaUrl={mediaUrl} mediaType={mediaType} compact />
        </div>
      )}
    </div>
  );
}
