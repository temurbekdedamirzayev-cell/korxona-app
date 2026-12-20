import { requirePagePermission } from "@/lib/auth/context";
import { DocDetail } from "../../doc-detail";

export default async function SalePage(props: PageProps<"/inventory/sales/[id]">) {
  const ctx = await requirePagePermission("sales.manage");
  const { id } = await props.params;
  return <DocDetail ctx={ctx} id={id} kind="sale" />;
}
