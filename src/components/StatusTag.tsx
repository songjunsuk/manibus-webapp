export function StatusTag({ status }: { status: string }) {
  let cls = 'tag tag-amber';
  if (status === '승인' || status === '완료') cls = 'tag tag-green';
  else if (status === '반려') cls = 'tag tag-red';
  else if (status === '점검 중') cls = 'tag tag-blue';
  return <span className={cls}>{status}</span>;
}
