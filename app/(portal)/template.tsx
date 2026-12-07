/** A template (unlike a layout) is re-created on every navigation, so each page slides and fades in and its blocks arrive one after another (see .page-enter in globals.css). */
export default function PortalTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
