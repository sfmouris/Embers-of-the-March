import Tafel from '@/components/tafel/Tafel';

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Tafel code={code.toUpperCase()} />;
}
