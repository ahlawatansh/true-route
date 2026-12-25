import React, { useState } from 'react';

interface ShareVerdictProps {
  onShareUrl: () => string;
}

export const ShareVerdict: React.FC<ShareVerdictProps> = ({ onShareUrl }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const url = onShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Link copied' : 'Copy shareable link'}
      aria-label={copied ? 'Link copied' : 'Copy shareable link'}
      className="flex items-center justify-center w-11 h-11 rounded-xl bg-[#080c18]/75 backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] text-slate-300 hover:text-white transition-all shrink-0"
    >
      <span
        className={`material-symbols-rounded text-[13px] ${
          copied ? 'text-blue-400' : 'text-slate-400'
        }`}
      >
        {copied ? 'check' : 'share'}
      </span>
    </button>
  );
};
