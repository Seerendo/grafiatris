import { t } from "@/app/i18n";
import type { Role } from "@/domain/permissions";

/** One made in the centre is called as somebody wrote it, in any language. */
export const roleName = ({ name, made }: Pick<Role, "name" | "made">) => (made ? name : t(name));
export const roleAbout = ({ about, made }: Pick<Role, "about" | "made">) =>
  made ? about : t(about);
