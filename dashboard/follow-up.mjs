// 按表中顺序重放请求和解除事件。普通进展记录不会清除待办。
export function pendingRecord(records, step) {
  let approval, pause;
  const design = step === 'approve-design';
  for (const [index, row] of records.entries()) {
    const event = row['事件']?.trim() ?? '';
    const note = row['内容']?.trim() ?? '';
    const target = { tab: 'records', record: String(index) };
    if (/^(?:暂停|已暂停)(?:$|[：:·\s])/.test(event)) pause = { action: `已暂停 · ${note || event}`, target };
    if (/^(?:恢复|解除暂停)(?:$|[：:·\s])/.test(event)) pause = null;
    if (/^(?:批准\s*(?:change|design)|撤回审批|要求修改|拒绝审批|升级)/i.test(event)) approval = null;
    if (!step.startsWith('approve-')) continue;
    // 兼容旧记录中写在内容里的“请求批准”。显式事件优先，避免把批准原话当成新请求。
    const request = /^(?:待批准|请求批准|等待批准)/.test(event) ||
      (!/批准|撤回|拒绝|修改/.test(event) && /^(?:待批准|请求批准|等待批准)/.test(note));
    if (!request || (design && /change/i.test(event)) || (!design && /design/i.test(event))) continue;
    const subject = design ? '设计与任务' : step === 'approve-change-tasks' ? '变更范围与任务' : '变更范围';
    approval = { action: `请批准${subject}${note ? ` · ${note}` : ''}`, target };
  }
  return { pause, approval };
}

export function acceptanceActions(change, rows, delivered) {
  const actions = [];
  for (const row of rows.filter((row) => change.acs.includes(row.AC))) {
    const fix = row['修复变更']?.trim();
    const target = { file: `${change.dir}/acceptance.md`, term: row.AC };
    if (row['结论'] === '不通过') {
      if (fix && delivered.has(fix)) actions.push({ action: `${row.AC} 待复验 · 修复 ${fix} 已交付`, rank: 1, target });
      else actions.push({ action: `${row.AC} 不通过 · ${fix ? `等待 ${fix} 修复` : '待安排修复'}`, rank: 0, target });
    } else if (row['结论'] === '待手测') actions.push({ action: `${row.AC} 待你手测`, rank: 1, target });
  }
  return actions.sort((a, b) => a.rank - b.rank);
}
