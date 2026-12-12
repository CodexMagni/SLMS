export const Logo = ({ className = '' }: { className?: string }) => (
  <span className={`inline-flex items-center gap-2.5 text-xl font-bold ${className}`}><img src="/icon.svg" alt="" className="size-9" />SLMS</span>
)
