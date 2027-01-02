// 하단 탭을 누르면 그 화면의 상단 서브탭도 항상 첫 칸으로 되돌린다. (2027-01-02 sw v47)
// 서브탭 선택은 sessionStorage에 기억해 두므로, 새로고침(F5)만 했을 때는 보고 있던 서브탭이 그대로 유지되고
// 하단 탭을 눌렀을 때만 아래 키를 지워 다음 렌더(재마운트)에서 첫 칸이 열리게 한다.
export const DRIVER_SUB_TAB_KEYS = ['manibus.driver.reqsub'] as const;
export const ADMIN_SUB_TAB_KEYS = [
  'manibus.admin.dispatchsub',
  'manibus.admin.approvalsub',
  'manibus.admin.maintsub',
  'manibus.admin.noticesub',
] as const;

/** 서브탭 기억 키를 지운다. sessionStorage를 쓸 수 없는 환경은 조용히 무시. */
export function clearSubTabKeys(keys: readonly string[]): void {
  try {
    keys.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // 무시
  }
}
