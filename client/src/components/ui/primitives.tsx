import React, { useEffect } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Loader2,
  X,
  UploadCloud,
  Film,
} from 'lucide-react';
import {
  PROJECT_STATUS_LABELS,
  type JobStatus,
  type ProjectStatus,
  type ProviderState,
} from '@ironframe/shared';

// ============================================================================
// Button & IconButton
// ============================================================================
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  loading = false,
  disabled,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  const variants = {
    primary:
      'bg-[#E03131] hover:bg-[#F04444] text-white border border-transparent focus-visible:ring-[#E03131]',
    secondary:
      'bg-[#222222] hover:bg-[#2B2B2B] text-[#F5F5F5] border border-[#2B2B2B] focus-visible:ring-[#71717A]',
    ghost:
      'bg-transparent hover:bg-[#222222] text-[#A1A1AA] hover:text-[#F5F5F5] border border-transparent',
    danger:
      'bg-[#D64545]/15 hover:bg-[#D64545]/25 text-[#F04444] border border-[#D64545]/40',
  };
  const sizes = {
    sm: 'h-8 px-3 text-xs gap-1.5',
    md: 'h-9 px-4 text-[13px] gap-2',
    lg: 'h-10 px-5 text-sm gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090909] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
};

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
}

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  children,
  className = '',
  type = 'button',
  ...rest
}) => (
  <button
    type={type}
    aria-label={label}
    title={label}
    className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#222222] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E03131] disabled:opacity-40 cursor-pointer ${className}`}
    {...rest}
  >
    {children}
  </button>
);

// ============================================================================
// Form Controls: Input, Textarea, Select
// ============================================================================
interface FieldWrapperProps {
  label?: string;
  hint?: string;
  error?: string;
  id?: string;
}

const baseInputClass =
  'w-full bg-[#111111] border border-[#2B2B2B] rounded-lg px-3 py-2 text-[13px] text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none focus:border-[#E03131] transition-colors disabled:opacity-50';

export const Input: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & FieldWrapperProps
> = ({ label, hint, error, id, className = '', ...rest }) => {
  const fieldId = id || (label ? `in-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-xs font-medium text-[#A1A1AA]">
          {label}
        </label>
      )}
      <input id={fieldId} className={`${baseInputClass} h-9 ${className}`} {...rest} />
      {hint && !error && <span className="text-[11px] text-[#71717A]">{hint}</span>}
      {error && <span className="text-[11px] text-[#D64545]">{error}</span>}
    </div>
  );
};

export const Textarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & FieldWrapperProps
> = ({ label, hint, error, id, className = '', ...rest }) => {
  const fieldId = id || (label ? `ta-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-xs font-medium text-[#A1A1AA]">
          {label}
        </label>
      )}
      <textarea id={fieldId} className={`${baseInputClass} min-h-[84px] resize-y ${className}`} {...rest} />
      {hint && !error && <span className="text-[11px] text-[#71717A]">{hint}</span>}
      {error && <span className="text-[11px] text-[#D64545]">{error}</span>}
    </div>
  );
};

export const Select: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & FieldWrapperProps
> = ({ label, hint, error, id, className = '', children, ...rest }) => {
  const fieldId = id || (label ? `sel-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-xs font-medium text-[#A1A1AA]">
          {label}
        </label>
      )}
      <select id={fieldId} className={`${baseInputClass} h-9 ${className}`} {...rest}>
        {children}
      </select>
      {hint && !error && <span className="text-[11px] text-[#71717A]">{hint}</span>}
      {error && <span className="text-[11px] text-[#D64545]">{error}</span>}
    </div>
  );
};

// ============================================================================
// Card, Badge, Tabs
// ============================================================================
export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}> = ({ children, className = '', padding = 'md' }) => {
  const paddings = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-6' };
  return (
    <div
      className={`bg-[#181818] border border-[#2B2B2B] rounded-xl ${paddings[padding]} ${className}`}
    >
      {children}
    </div>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'red' | 'green' | 'amber' | 'blue';
  className?: string;
}> = ({ children, tone = 'neutral', className = '' }) => {
  const tones = {
    neutral: 'bg-[#222222] text-[#A1A1AA] border-[#2B2B2B]',
    red: 'bg-[#E03131]/12 text-[#F04444] border-[#E03131]/30',
    green: 'bg-[#22A06B]/12 text-[#22A06B] border-[#22A06B]/30',
    amber: 'bg-[#D99A28]/12 text-[#D99A28] border-[#D99A28]/30',
    blue: 'bg-sky-500/12 text-sky-400 border-sky-500/30',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium leading-tight ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const Tabs: React.FC<{
  items: Array<{ id: string; label: string; count?: number }>;
  activeId: string;
  onChange: (id: string) => void;
}> = ({ items, activeId, onChange }) => (
  <div className="flex items-center gap-1 border-b border-[#2B2B2B] overflow-x-auto">
    {items.map((item) => {
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          className={`px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
            active
              ? 'border-[#E03131] text-[#F5F5F5]'
              : 'border-transparent text-[#A1A1AA] hover:text-[#F5F5F5]'
          }`}
        >
          {item.label}
          {item.count !== undefined && (
            <span className="ml-1.5 text-[11px] text-[#71717A] tabular-nums">({item.count})</span>
          )}
        </button>
      );
    })}
  </div>
);

// ============================================================================
// StatusIndicator & ProgressDisplay
// ============================================================================
export const StatusIndicator: React.FC<{ status: ProjectStatus | string }> = ({ status }) => {
  const s = status as ProjectStatus;
  const label = PROJECT_STATUS_LABELS[s] || status;

  if (s === 'APPROVED' || s === 'PUBLISHED') {
    return (
      <Badge tone="green">
        <CheckCircle2 className="w-3 h-3" />
        {label}
      </Badge>
    );
  }
  if (s === 'AWAITING_REVIEW') {
    return (
      <Badge tone="amber">
        <Clock className="w-3 h-3" />
        {label}
      </Badge>
    );
  }
  if (s === 'CHANGES_REQUESTED') {
    return (
      <Badge tone="red">
        <AlertTriangle className="w-3 h-3" />
        {label}
      </Badge>
    );
  }
  if (s === 'PROCESSING') {
    return (
      <Badge tone="blue">
        <Loader2 className="w-3 h-3 animate-spin" />
        {label}
      </Badge>
    );
  }
  if (s === 'IN_PRODUCTION' || s === 'EDITING') {
    return <Badge tone="blue">{label}</Badge>;
  }
  return <Badge tone="neutral">{label}</Badge>;
};

export const ProviderStatusBadge: React.FC<{ state: ProviderState }> = ({ state }) => {
  if (state === 'CONNECTED') {
    return (
      <Badge tone="green">
        <CheckCircle2 className="w-3 h-3" />
        Connected
      </Badge>
    );
  }
  if (state === 'QUOTA_LIMITED') {
    return (
      <Badge tone="amber">
        <AlertTriangle className="w-3 h-3" />
        Quota Limited
      </Badge>
    );
  }
  if (state === 'UNAVAILABLE') {
    return (
      <Badge tone="red">
        <XCircle className="w-3 h-3" />
        Unavailable
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <Clock className="w-3 h-3" />
      Waiting for config
    </Badge>
  );
};

export const ProgressDisplay: React.FC<{
  status: JobStatus | string;
  progress: number;
  errorMessage?: string | null;
}> = ({ status, progress, errorMessage }) => {
  const pct = Math.min(100, Math.max(0, Number(progress || 0)));
  const barColor =
    status === 'SUCCEEDED'
      ? 'bg-[#22A06B]'
      : status === 'FAILED'
        ? 'bg-[#D64545]'
        : 'bg-[#E03131]';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#F5F5F5]">{status}</span>
        <span className="text-[#A1A1AA] tabular-nums">{pct}%</span>
      </div>
      <div className="h-1.5 w-full bg-[#222222] rounded-full overflow-hidden">
        <div
          className={`h-full ${barColor} transition-all duration-300`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {errorMessage && <p className="text-[11px] text-[#D64545] break-words">{errorMessage}</p>}
    </div>
  );
};

// ============================================================================
// Dialog & ConfirmDialog
// ============================================================================
export const Dialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, description, children, maxWidth = 'max-w-lg' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} bg-[#181818] border border-[#2B2B2B] rounded-xl shadow-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between px-5 py-4 border-b border-[#2B2B2B]">
          <div>
            <h2 className="text-base font-semibold text-[#F5F5F5]">{title}</h2>
            {description && <p className="text-xs text-[#A1A1AA] mt-0.5">{description}</p>}
          </div>
          <IconButton label="Close dialog" onClick={onClose}>
            <X className="w-4 h-4" />
          </IconButton>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  loading?: boolean;
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  loading = false,
}) => (
  <Dialog open={open} onClose={onClose} title={title} maxWidth="max-w-md">
    <p className="text-sm text-[#A1A1AA]">{message}</p>
    <div className="flex justify-end gap-2 mt-5">
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button variant="danger" onClick={onConfirm} loading={loading}>
        {confirmLabel}
      </Button>
    </div>
  </Dialog>
);

// ============================================================================
// EmptyState, LoadingState, FileUploader, VideoPreview
// ============================================================================
export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="border border-dashed border-[#2B2B2B] bg-[#111111]/60 rounded-xl p-8 text-center flex flex-col items-center justify-center">
    <div className="w-10 h-10 rounded-lg bg-[#181818] border border-[#2B2B2B] flex items-center justify-center text-[#A1A1AA] mb-3">
      {icon || <Film className="w-5 h-5" />}
    </div>
    <h3 className="text-sm font-semibold text-[#F5F5F5]">{title}</h3>
    <p className="text-xs text-[#A1A1AA] max-w-md mt-1">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading workspace...' }) => (
  <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-[#A1A1AA]">
    <Loader2 className="w-5 h-5 animate-spin text-[#E03131]" />
    <span className="text-xs">{label}</span>
  </div>
);

export const FileUploader: React.FC<{
  accept?: string;
  label?: string;
  hint?: string;
  uploading?: boolean;
  onFileSelected: (file: File) => void;
}> = ({
  accept = 'video/*,image/*,audio/*,.srt,.vtt',
  label = 'Upload authorised media file',
  hint = 'MP4, MOV, WebM, JPG, PNG, MP3, WAV, or SRT/VTT (up to 250 MB)',
  uploading = false,
  onFileSelected,
}) => (
  <label className="block border border-dashed border-[#2B2B2B] hover:border-[#E03131]/60 bg-[#111111] rounded-xl p-5 text-center cursor-pointer transition-colors">
    <input
      type="file"
      accept={accept}
      className="hidden"
      disabled={uploading}
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onFileSelected(f);
        e.target.value = '';
      }}
    />
    <UploadCloud className="w-6 h-6 mx-auto text-[#A1A1AA] mb-2" />
    <div className="text-[13px] font-medium text-[#F5F5F5]">
      {uploading ? 'Uploading and probing media...' : label}
    </div>
    <div className="text-[11px] text-[#71717A] mt-1">{hint}</div>
  </label>
);

export const VideoPreview: React.FC<{
  assetId: string;
  mimeType?: string;
  aspectRatio?: string;
  className?: string;
  controls?: boolean;
}> = ({ assetId, mimeType = 'video/mp4', className = '', controls = true }) => {
  const src = `/api/v1/assets/${assetId}/stream`;
  if (mimeType.startsWith('image/')) {
    return (
      <img
        src={src}
        alt="Asset preview"
        className={`w-full h-full object-contain bg-black rounded-lg ${className}`}
      />
    );
  }
  if (mimeType.startsWith('audio/')) {
    return (
      <div className={`bg-[#111111] border border-[#2B2B2B] rounded-lg p-4 ${className}`}>
        <audio src={src} controls={controls} className="w-full" />
      </div>
    );
  }
  return (
    <video
      key={assetId}
      src={src}
      controls={controls}
      playsInline
      className={`w-full h-full object-contain bg-black rounded-lg ${className}`}
    />
  );
};
