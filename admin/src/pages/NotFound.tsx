import { t } from "~/i18n";
import { LinkButton } from "~/components/ui/Button";
import { EmptyState } from "~/components/ui/EmptyState";

export default function NotFound() {
  return <EmptyState title={t("notFound.title")} action={<LinkButton href="/">{t("nav.dashboard")}</LinkButton>} />;
}
