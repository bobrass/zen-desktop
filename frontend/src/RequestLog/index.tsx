import { Button, ButtonGroup, CardList, Card, Tag, Collapse, Intent, CompoundTag, HTMLTable, InputGroup } from '@blueprintjs/core';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EventsOn } from 'wails/runtime';
import './index.css';

interface Rule {
  filterName: string;
  rawRule: string;
}

interface Process {
  id: number;
  name: string;
  diskPath: string;
  // The system service that made the request on the process's behalf, such as
  // WebKit's networking process on macOS.
  via?: Process;
}

enum FilterActionKind {
  Block = 'block',
  Redirect = 'redirect',
  Modify = 'modify',
}

type LogFilter = 'all' | FilterActionKind;

interface FilterAction {
  id: string;
  kind: FilterActionKind;
  method: string;
  url: string;
  to: string;
  referer: string;
  cname?: string;
  rules: Rule[];
  process: Process;
  createdAt: Date;
}

export function RequestLog() {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<FilterAction[]>([]);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<LogFilter>('all');

  useEffect(() => {
    const cancel = EventsOn('filter:action', (action: Omit<FilterAction, 'id' | 'createdAt'>) => {
      setLogs((currentLogs) =>
        [
          {
            ...action,
            id: id(),
            createdAt: new Date(),
          },
          ...currentLogs,
        ].slice(0, 500),
      );
    });

    return () => {
      cancel();
    };
  }, []);

  const counts = useMemo(
    () => ({
      all: logs.length,
      block: logs.filter((log) => log.kind === FilterActionKind.Block).length,
      modify: logs.filter((log) => log.kind === FilterActionKind.Modify).length,
      redirect: logs.filter((log) => log.kind === FilterActionKind.Redirect).length,
    }),
    [logs],
  );

  const visibleLogs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();

    return logs.filter((log) => {
      if (activeFilter !== 'all' && log.kind !== activeFilter) {
        return false;
      }

      if (!query) {
        return true;
      }

      const searchableText = [
        log.url,
        getHostname(log.url),
        log.to,
        log.method,
        log.kind,
        log.process?.id,
        log.process?.name,
        log.process?.diskPath,
        log.process?.via?.id,
        log.process?.via?.name,
        log.process?.via?.diskPath,
        log.referer,
        log.cname,
        ...log.rules.flatMap((rule) => [rule.filterName, rule.rawRule]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();

      return searchableText.includes(query);
    });
  }, [logs, search, activeFilter]);

  return (
    <div className="request-log">
      <div className="request-log__toolbar">
        <InputGroup
          aria-label={t('requestLog.search')}
          className="request-log__search"
          leftIcon="search"
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('requestLog.searchPlaceholder')}
          value={search}
        />
        <Button
          disabled={logs.length === 0}
          icon="trash"
          onClick={() => setLogs([])}
          title={t('requestLog.clear')}
        >
          {t('requestLog.clear')}
        </Button>
      </div>

      <div className="request-log__overview">
        <div className="request-log__counts" aria-label={t('requestLog.requestCounts')}>
          <span><strong>{counts.all}</strong> {t('requestLog.total')}</span>
          <span className="request-log__count--blocked"><strong>{counts.block}</strong> {t('requestLog.blocked')}</span>
          <span className="request-log__count--modified"><strong>{counts.modify}</strong> {t('requestLog.modified')}</span>
          <span className="request-log__count--redirected"><strong>{counts.redirect}</strong> {t('requestLog.redirected')}</span>
        </div>
        <ButtonGroup className="request-log__filters" minimal>
          <Button active={activeFilter === 'all'} onClick={() => setActiveFilter('all')}>
            {t('requestLog.all')} <span className="request-log__filter-count">{counts.all}</span>
          </Button>
          <Button active={activeFilter === FilterActionKind.Block} onClick={() => setActiveFilter(FilterActionKind.Block)}>
            {t('requestLog.blocked')} <span className="request-log__filter-count">{counts.block}</span>
          </Button>
          <Button active={activeFilter === FilterActionKind.Modify} onClick={() => setActiveFilter(FilterActionKind.Modify)}>
            {t('requestLog.modified')} <span className="request-log__filter-count">{counts.modify}</span>
          </Button>
          <Button active={activeFilter === FilterActionKind.Redirect} onClick={() => setActiveFilter(FilterActionKind.Redirect)}>
            {t('requestLog.redirected')} <span className="request-log__filter-count">{counts.redirect}</span>
          </Button>
        </ButtonGroup>
      </div>

      {logs.length === 0 ? (
        <p className="request-log__empty">{t('requestLog.emptyState')}</p>
      ) : visibleLogs.length === 0 ? (
        <p className="request-log__empty">{t('requestLog.noResults')}</p>
      ) : (
        <CardList compact>
          {visibleLogs.map((log) => (
            <RequestLogCard log={log} key={log.id} />
          ))}
        </CardList>
      )}
      {logs.length > 0 && (
        <div className="request-log__footer">
          {t('requestLog.showing', { visible: visibleLogs.length, total: logs.length })}
        </div>
      )}
    </div>
  );
}

function RequestLogCard({ log }: { log: FilterAction }) {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  const hostname = getHostname(log.url);

  let tagIntent: Intent;
  switch (log.kind) {
    case FilterActionKind.Block:
      tagIntent = Intent.DANGER;
      break;
    case FilterActionKind.Modify:
    case FilterActionKind.Redirect:
      tagIntent = Intent.WARNING;
      break;
    default:
      tagIntent = Intent.NONE;
  }

  const hasProcessId = log.process.id > 0;
  const hasProcessPath = Boolean(log.process.diskPath);

  return (
    <>
      <Card className="request-log__card" interactive onClick={() => setIsOpen(!isOpen)}>
        <div className="request-log__card__summary">
          <Tag minimal intent={tagIntent}>{t(`requestLog.action.${log.kind}`)}</Tag>
          <Tag minimal>{log.method}</Tag>
          <Tag minimal className="request-log__card__hostname">{hostname}</Tag>
          <Tag minimal className="request-log__card__process-tag" title={log.process.name}>
            {log.process.name || t('requestLog.unknownProcess')}
          </Tag>
        </div>
        <div className="bp6-text-muted">{log.createdAt.toLocaleTimeString(i18n.language, { timeStyle: 'short' })}</div>
      </Card>

      <Collapse isOpen={isOpen}>
        <Card className="request-log__card__details" compact>
          <div className="request-log__card__details__section">
            <div className="request-log__card__details__section-header">
              <div className="request-log__card__details__section-title">{t('requestLog.request')}</div>
            </div>
            <div className="request-log__card__details__group">
              <div className="request-log__card__details__field request-log__card__details__field--tag">
                <div className="request-log__card__details__value">
                  <CompoundTag leftContent={t('requestLog.method')} minimal>{log.method}</CompoundTag>
                  <CompoundTag leftContent={t('requestLog.actionLabel')} minimal>{t(`requestLog.action.${log.kind}`)}</CompoundTag>
                </div>
              </div>
              <DetailField label={t('requestLog.url')} value={log.url} />
              {log.cname && <DetailField label="CNAME" value={log.cname} />}
              {log.kind === FilterActionKind.Redirect && <DetailField label={t('requestLog.redirectedTo')} value={log.to} />}
              {log.referer && <DetailField label={t('requestLog.referer')} value={log.referer} />}
            </div>
          </div>
          <div className="request-log__card__details__section">
            <div className="request-log__card__details__section-header">
              <div className="request-log__card__details__section-title">{t('requestLog.process')}</div>
            </div>
            <div className="request-log__card__details__group">
              <div className="request-log__card__details__field request-log__card__details__field--tag request-log__card__details__field--process-summary">
                <div className="request-log__card__details__value">
                  {hasProcessId && <CompoundTag leftContent="PID" minimal>{log.process.id}</CompoundTag>}
                  <CompoundTag
                    leftContent={t('requestLog.processName')}
                    minimal
                    className="request-log__card__details__process-name-tag"
                    title={log.process.name}
                  >
                    {log.process.name || t('requestLog.unknownProcess')}
                  </CompoundTag>
                </div>
              </div>
              {hasProcessPath && <DetailField label={t('requestLog.processPath')} value={log.process.diskPath} />}
              {log.process.via && (
                <DetailField label={t('requestLog.via')} value={`${log.process.via.name} (PID ${log.process.via.id})`} />
              )}
            </div>
          </div>
          <div className="request-log__card__details__section">
            <div className="request-log__card__details__section-header">
              <div className="request-log__card__details__section-title">{t('requestLog.rules')}</div>
              <Tag minimal>{log.rules.length}</Tag>
            </div>
            {log.rules.length > 0 ? (
              <HTMLTable bordered compact striped className="request-log__card__details__rules">
                <thead>
                  <tr><th>{t('requestLog.filterName')}</th><th>{t('requestLog.rule')}</th></tr>
                </thead>
                <tbody>
                  {log.rules.map((rule, index) => (
                    <tr key={`${rule.filterName}-${rule.rawRule}-${index}`}>
                      <td>{rule.filterName}</td>
                      <td>{rule.rawRule}</td>
                    </tr>
                  ))}
                </tbody>
              </HTMLTable>
            ) : (
              <div className="bp6-text-muted">{t('requestLog.noMatchingRules')}</div>
            )}
          </div>
        </Card>
      </Collapse>
    </>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="request-log__card__details__field request-log__card__details__field--text">
      <div className="request-log__card__details__label">{label}:</div>
      <div className="request-log__card__details__value">{value}</div>
    </div>
  );
}

function getHostname(url: string): string {
  try {
    // The base URL also handles protocol-relative and //hostname:port values.
    return new URL(url, 'http://foo').hostname || url;
  } catch {
    return url;
  }
}

function id(): string {
  return Math.random().toString(36).slice(2, 9);
}
