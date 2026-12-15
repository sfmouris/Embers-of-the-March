import Speel from '@/components/speel/Speel';

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <Speel code={code.toUpperCase()} />;
}
