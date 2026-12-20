import { requirePagePermission } from "@/lib/auth/context";
import { DocDetail } from "../../doc-detail";

export default async function PurchasePage(props: PageProps<"/inventory/purchases/[id]">) {
  const ctx = await requirePagePermission("inventory.manage");
  const { id } = await props.params;
  return <DocDetail ctx={ctx} id={id} kind="purchase" />;
}
