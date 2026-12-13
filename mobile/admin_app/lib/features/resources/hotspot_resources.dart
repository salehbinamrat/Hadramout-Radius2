import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api/api_client.dart';
import '../../core/crud/crud_list_screen.dart';
import '../../core/crud/lookups.dart';
import '../../core/files.dart';
import '../../core/formatters.dart';
import '../../core/forms/field_spec.dart';
import '../../core/forms/form_screen.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/detail.dart';
import '../../core/widgets/dialogs.dart';
import '../../core/widgets/entity_tile.dart';
import '../../core/guides/guides.dart';
import '../print/voucher_print.dart';

final _api = ApiClient.instance;

Widget _activePill(Json i) =>
    i['isActive'] == false ? const StatusPill(label: 'غير نشط', tone: Tone.neutral) : const StatusPill(label: 'نشط', tone: Tone.success);

const _units = {'MINUTES': 'menit', 'HOURS': 'jam', 'DAYS': 'hari', 'MONTHS': 'bulan'};
String validityText(Json? p) => p == null ? '-' : '${p['validityValue'] ?? '-'} ${_units[p['validityUnit']] ?? p['validityUnit'] ?? ''}';

String _bytes(num b) {
  if (b >= 1 << 30) return '${(b / (1 << 30)).toStringAsFixed(b % (1 << 30) == 0 ? 0 : 1)} GB';
  return '${(b / (1 << 20)).round()} MB';
}

/// Profil Hotspot — mirrors /admin/hotspot/profile.
CrudConfig hotspotProfilesConfig() {
  Json payload(Json v) {
    final quota = v.remove('usageQuotaValue') as num?;
    final unit = v.remove('usageQuotaUnit') ?? 'MB';
    final dl = v.remove('speedDownload') ?? 0;
    final ul = v.remove('speedUpload') ?? 0;
    final burst = (v.remove('speedBurst') as String?)?.trim();
    return {
      ...v,
      'speed': burst != null && burst.isNotEmpty ? burst : '${dl}M/${ul}M',
      'usageQuota': quota == null || quota <= 0 ? null : (quota * (unit == 'GB' ? 1 << 30 : 1 << 20)).floor(),
      'usageDuration': (v['usageDuration'] as num?) == null || (v['usageDuration'] as num) <= 0 ? null : v['usageDuration'],
    };
  }

  Json initial(Json p) {
    final speed = (p['speed'] as String?) ?? '';
    final parts = speed.trim().split(RegExp(r'\s+'));
    final simple = parts.first.split('/');
    num? mbps(String s) {
      final n = num.tryParse(s.replaceAll(RegExp(r'[^0-9.]'), ''));
      if (n == null) return null;
      return s.toLowerCase().endsWith('k') ? n / 1024 : n;
    }

    final quota = p['usageQuota'] is num ? p['usageQuota'] as num : num.tryParse('${p['usageQuota'] ?? ''}');
    final gb = quota != null && quota >= (1 << 30) && quota % (1 << 30) == 0;
    return {
      ...p,
      'speedDownload': simple.isNotEmpty ? mbps(simple[0]) : null,
      'speedUpload': simple.length > 1 ? mbps(simple[1]) : null,
      'speedBurst': parts.length >= 3 ? speed : null,
      'usageQuotaValue': quota == null ? null : (gb ? quota / (1 << 30) : quota / (1 << 20)).round(),
      'usageQuotaUnit': gb ? 'GB' : 'MB',
    };
  }

  return CrudConfig(
    title: 'Profil Hotspot',
    noun: 'Profil',
    icon: Icons.wifi_rounded,
    tone: Tone.accent,
    fetch: (_) => _api.get('/api/hotspot/profiles'),
    listKey: 'profiles',
    titleOf: (p) => str(p, 'name') ?? '-',
    subtitleOf: (p) => '${p['speed'] ?? '-'} · ${validityText(p)}',
    metaOf: (p) => [
      'Modal ${formatCurrency(numOf(p, 'costPrice'))}',
      if (numOf(p, 'resellerFee') > 0) 'Fee agent ${formatCurrency(numOf(p, 'resellerFee'))}',
      if (p['usageQuota'] != null) 'Kuota ${_bytes(numOf(p, 'usageQuota'))}',
    ].join(' · '),
    trailingOf: (context, p) => AmountTrailing(amount: formatCurrency(numOf(p, 'sellingPrice')), pill: p['isActive'] == false ? _activePill(p) : null),
    sectionsOf: (context, p) => [
      DetailSection(
        title: 'السعر',
        rows: [
          InfoRow('Harga jual', formatCurrency(numOf(p, 'sellingPrice'))),
          InfoRow('Harga modal', formatCurrency(numOf(p, 'costPrice'))),
          InfoRow('Fee agent', formatCurrency(numOf(p, 'resellerFee'))),
        ],
      ),
      DetailSection(
        title: 'Layanan',
        rows: [
          InfoRow('Kecepatan', str(p, 'speed'), copyable: true),
          InfoRow('Masa aktif', validityText(p)),
          InfoRow('Kuota', p['usageQuota'] == null ? 'Tanpa batas' : _bytes(numOf(p, 'usageQuota'))),
          InfoRow('Durasi pakai', p['usageDuration'] == null ? 'Tanpa batas' : '${p['usageDuration']} ${_units[p['usageDurationUnit']] ?? ''}'),
          InfoRow('Perangkat bersamaan', str(p, 'sharedUsers')),
          InfoRow('Group profile', str(p, 'groupProfile'), copyable: true),
          InfoRow('Bisa dijual agent', p['agentAccess'] == true ? 'Ya' : 'Tidak'),
          InfoRow('Dijual di e-voucher', p['eVoucherAccess'] == true ? 'Ya' : 'Tidak'),
        ],
      ),
    ],
    fields: (p) => [
      const FieldSpec('name', 'Nama profil', required: true, hint: 'mis. 1 Hari 5 Mbps'),
      const FieldSpec.section('السعر'),
      const FieldSpec('costPrice', 'Harga modal (Rp)', type: FieldType.integer, required: true, min: 0),
      const FieldSpec('resellerFee', 'Fee agent (Rp)', type: FieldType.integer, initial: 0, min: 0, helper: 'Harga jual = modal + fee agent.'),
      const FieldSpec.section('Kecepatan'),
      const FieldSpec('speedDownload', 'Download (Mbps)', type: FieldType.decimal, initial: 5, required: true),
      const FieldSpec('speedUpload', 'Upload (Mbps)', type: FieldType.decimal, initial: 5, required: true),
      const FieldSpec('speedBurst', 'Rate limit lengkap (burst)', hint: '5M/5M 10M/10M 4M/4M 8', helper: 'Kosongkan untuk memakai kecepatan di atas.'),
      const FieldSpec.section('Masa aktif & batas'),
      const FieldSpec('validityValue', 'Masa aktif', type: FieldType.integer, required: true, min: 1),
      const FieldSpec(
        'validityUnit',
        'Satuan',
        type: FieldType.select,
        required: true,
        initial: 'HOURS',
        options: [('MINUTES', 'Menit'), ('HOURS', 'Jam'), ('DAYS', 'Hari'), ('MONTHS', 'Bulan')],
      ),
      const FieldSpec('usageQuotaValue', 'Kuota data', type: FieldType.integer, min: 0, helper: 'Kosongkan untuk tanpa batas.'),
      const FieldSpec('usageQuotaUnit', 'Satuan kuota', type: FieldType.select, initial: 'MB', options: [('MB', 'MB'), ('GB', 'GB')]),
      const FieldSpec('usageDuration', 'Batas durasi pakai', type: FieldType.integer, min: 0, helper: 'Total waktu online. Kosongkan untuk tanpa batas.'),
      const FieldSpec(
        'usageDurationUnit',
        'Satuan durasi',
        type: FieldType.select,
        initial: 'HOURS',
        options: [('MINUTES', 'Menit'), ('HOURS', 'Jam'), ('DAYS', 'Hari')],
      ),
      const FieldSpec('sharedUsers', 'Perangkat bersamaan', type: FieldType.integer, initial: 1, min: 1),
      const FieldSpec('groupProfile', 'Group profile RADIUS', initial: 'salfanetradius'),
      const FieldSpec.section('Penjualan'),
      const FieldSpec('agentAccess', 'Bisa dijual agent', type: FieldType.toggle, initial: true),
      const FieldSpec('eVoucherAccess', 'Dijual di e-voucher online', type: FieldType.toggle, initial: true),
      if (p != null) const FieldSpec('isActive', 'Profil aktif', type: FieldType.toggle, initial: true),
    ],
    initialOf: initial,
    create: (v) => _api.post('/api/hotspot/profiles', data: payload(v)),
    update: (p, v) => _api.put('/api/hotspot/profiles', data: {'id': p['id'], ...payload(v)}),
    delete: CrudRoutes.deleteWithQueryId('/api/hotspot/profiles'),
    deleteMessage: (p) => 'Profil "${p['name']}" dihapus dari sistem dan dari router lokal.',
    itemActions: [
      CommonActions.confirmPost('متزامن ke راوتر', Icons.sync_rounded, (_) => '/api/hotspot/profiles/sync', body: (p) => {'profileId': p['id']}, long: true),
    ],
    toolbar: [
      CommonActions.confirmPost(
        'متزامن جميع profil',
        Icons.sync_rounded,
        (_) => '/api/hotspot/profiles/sync',
        confirm: 'Semua profil hotspot ditulis ulang ke RADIUS dan router lokal.',
        long: true,
      ),
    ],
  );
}

/// Template cetak voucher — mirrors /admin/hotspot/template.
/// Template colour lives in one CSS line, `.vc-theme { --vc-warna: …; --vc-teks: … }`
/// (same convention as the web editor's colour picker).
final _themeRe = RegExp(r'(\.vc-theme\s*\{[^}]*?--vc-warna:\s*)(#[0-9a-fA-F]{3,8})([^}]*?--vc-teks:\s*)(#[0-9a-fA-F]{3,8})');

const _voucherSwatches = [
  ('#1d4ed8', 'Biru'),
  ('#0f766e', 'Tosca'),
  ('#15803d', 'Hijau'),
  ('#ea580c', 'Oranye'),
  ('#ff8c00', 'Oranye terang'),
  ('#dc2626', 'Merah'),
  ('#db2777', 'Pink'),
  ('#7c3aed', 'Ungu'),
  ('#111111', 'Hitam'),
];

String? voucherTemplateColor(String html) => _themeRe.firstMatch(html)?.group(2)?.toLowerCase();

String _readableTextOn(String hex) {
  var h = hex.replaceFirst('#', '');
  if (h.length == 3) h = h.split('').map((c) => '$c$c').join();
  double ch(int i) {
    final c = int.parse(h.substring(i, i + 2), radix: 16) / 255;
    return c <= 0.03928 ? c / 12.92 : math.pow((c + 0.055) / 1.055, 2.4).toDouble();
  }

  return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4) > 0.179 ? '#111111' : '#ffffff';
}

String setVoucherTemplateColor(String html, String hex) => html.replaceFirstMapped(_themeRe, (m) => '${m[1]}$hex${m[3]}${_readableTextOn(hex)}');

/// The original orange card (hard-coded #ff8c00) predates the colour line;
/// same in-place conversion as the web editor's enableVoucherColor.
bool _canEnableVoucherColor(String html) =>
    voucherTemplateColor(html) == null && RegExp('#ff8c00', caseSensitive: false).hasMatch(html) && html.contains('voucher-card');

String _enableVoucherColor(String html) {
  const themeLine = '/* WARNA: cukup ubah --vc-warna (dan --vc-teks = warna tulisan di atasnya). */\n.vc-theme { --vc-warna: #ff8c00; --vc-teks: #ffffff; }\n';
  var out = html
      .replaceAll('class="voucher-card ', 'class="vc-theme voucher-card ')
      .replaceAll(RegExp(r'background:\s*#ff8c00;\s*color:\s*#fff;', caseSensitive: false), 'background: var(--vc-warna); color: var(--vc-teks);')
      .replaceAll(RegExp(r'color:\s*#ff8c00;', caseSensitive: false), 'color: color-mix(in srgb, var(--vc-warna) 80%, #000000);')
      .replaceAll(RegExp(r'1px dashed #ffa500;', caseSensitive: false), '1px dashed var(--vc-warna);')
      .replaceAll(RegExp(r'background:\s*#fffaf0;', caseSensitive: false), 'background: color-mix(in srgb, var(--vc-warna) 8%, #ffffff);');
  out = out.contains('<style>')
      ? out.replaceFirst('<style>', '<style>\n$themeLine')
      : out.replaceFirstMapped(RegExp(r'(\{include file="rad-template-header\.tpl"\}\n?)'), (m) => '${m[1]}<style>\n$themeLine</style>\n');
  return out;
}

/// Built-in models served by the backend (GET /api/voucher-templates/presets).
Map<String, Json> _templatePresets = {};

Future<FieldOptions> _loadTemplatePresets() async {
  final list = extractList(await _api.get('/api/voucher-templates/presets'), listKey: 'presets');
  _templatePresets = {for (final p in list) '${p['key']}': p};
  return [for (final p in list) ('${p['key']}', '${p['name']} · ${p['perA4']}/A4')];
}

CrudConfig voucherTemplatesConfig() => CrudConfig(
  title: 'Template Voucher',
  noun: 'Template',
  icon: Icons.print_rounded,
  tone: Tone.violet,
  fetch: (_) => _api.get('/api/voucher-templates'),
  titleOf: (t) => str(t, 'name') ?? '-',
  subtitleOf: (t) => t['isDefault'] == true ? 'Dipakai otomatis saat cetak' : null,
  statusOf: _activePill,
  sectionsOf: (context, t) => [
    DetailSection(
      rows: [
        InfoRow('Template utama', t['isDefault'] == true ? 'Ya' : 'Tidak'),
        InfoRow('Status', t['isActive'] == false ? 'غير نشط' : 'نشط'),
        InfoRow('Panjang HTML', '${(t['htmlTemplate'] as String?)?.length ?? 0} karakter'),
      ],
    ),
  ],
  fields: (t) => [
    if (t == null)
      const FieldSpec(
        'preset',
        'Mulai dari model',
        type: FieldType.select,
        loadOptions: _loadTemplatePresets,
        helper: 'Isi HTML diambil dari model ini bila kolom HTML dikosongkan.',
      ),
    const FieldSpec('name', 'Nama template', required: true),
    FieldSpec(
      'htmlTemplate',
      'HTML template',
      type: FieldType.multiline,
      required: t != null,
      helper:
          "Variabel: {\$vs['code']}, {\$vs['secret']}, {\$vs['validity']}, {\$vs['quota']}, {\$vs['router_name']}, {number_format(\$vs['total'], 0, ',', '.')}. Edit besar lebih nyaman di web.",
    ),
    const FieldSpec('isDefault', 'Jadikan template utama saat cetak', type: FieldType.toggle),
    const FieldSpec('isActive', 'نشط', type: FieldType.toggle, initial: true),
  ],
  create: (v) {
    final preset = _templatePresets[v.remove('preset')];
    if (isBlank(v['htmlTemplate'])) {
      if (preset == null) throw ApiException('اختر model أو isi HTML template.');
      v['htmlTemplate'] = preset['htmlTemplate'];
    }
    return _api.post('/api/voucher-templates', data: v);
  },
  update: CrudRoutes.putById('/api/voucher-templates'),
  delete: CrudRoutes.deleteById('/api/voucher-templates'),
  metaOf: (t) => voucherTemplateColor('${t['htmlTemplate'] ?? ''}') == null ? null : 'Warna ${voucherTemplateColor('${t['htmlTemplate']}')}',
  itemActions: [
    CrudAction('تعديل warna', Icons.palette_rounded, (ctx, t) async {
      var html = '${t['htmlTemplate'] ?? ''}';
      if (_canEnableVoucherColor(html)) html = _enableVoucherColor(html);
      final current = voucherTemplateColor(html);
      if (current == null) {
        await showDialog<void>(
          context: ctx,
          builder: (dc) => AlertDialog(
            title: const Text('Warna belum bisa diubah'),
            content: const Text('Template ini tidak memakai variabel warna. Gunakan "Ganti dengan model" untuk memasang model bawaan, lalu ubah warnanya.'),
            actions: [TextButton(onPressed: () => Navigator.of(dc).pop(), child: const Text('Mengerti'))],
          ),
        );
        return false;
      }
      return openForm(
        ctx,
        title: 'Warna ${t['name'] ?? 'template'}',
        fields: [
          FieldSpec('swatch', 'اختر warna', type: FieldType.select, options: [for (final (hex, name) in _voucherSwatches) (hex, '$name  $hex')]),
          FieldSpec(
            'hex',
            'Atau kode warna',
            hint: '#1d4ed8',
            helper: 'Dipakai bila diisi. Format #RRGGBB.',
            validator: (v, _) {
              final s = '${v ?? ''}'.trim();
              return s.isEmpty || RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(s) ? null : 'Format #RRGGBB';
            },
          ),
        ],
        initial: {'swatch': _voucherSwatches.any((w) => w.$1 == current) ? current : null},
        success: 'Warna template diubah.',
        onSubmit: (v) {
          final hex = isBlank(v['hex']) ? '${v['swatch'] ?? ''}' : '${v['hex']}'.trim().toLowerCase();
          if (hex.isEmpty) throw ApiException('اختر warna dulu.');
          return _api.put(
            '/api/voucher-templates/${t['id']}',
            data: {'name': t['name'], 'htmlTemplate': setVoucherTemplateColor(html, hex), 'isDefault': t['isDefault'], 'isActive': t['isActive']},
          );
        },
      );
    }, kind: ActionKind.primary),
    CommonActions.form(
      'Ganti dengan model',
      Icons.dashboard_customize_rounded,
      fields: (_) => const [
        FieldSpec.note('Isi HTML template ini diganti dengan model bawaan. Nama dan status tetap.'),
        FieldSpec('preset', 'Model', type: FieldType.select, required: true, loadOptions: _loadTemplatePresets),
      ],
      submitLabel: 'Ganti',
      success: 'Template diganti dengan model baru.',
      submit: (t, v) {
        final preset = _templatePresets['${v['preset']}'];
        if (preset == null) throw ApiException('Model غير موجود.');
        return _api.put(
          '/api/voucher-templates/${t['id']}',
          data: {'name': t['name'], 'htmlTemplate': preset['htmlTemplate'], 'isDefault': t['isDefault'], 'isActive': t['isActive']},
        );
      },
    ),
  ],
  toolbar: [
    CommonActions.confirmPost(
      'Pasang template bawaan',
      Icons.library_add_rounded,
      (_) => '/api/voucher-templates/presets',
      body: (_) => const {},
      confirm: 'Menambahkan model yang belum ada: Kartu Standar 50/A4, Kartu Standar Besar 21/A4, Ringkas 50/A4, Mini 60/A4.',
    ),
  ],
);

/// Agent (reseller voucher) — mirrors /admin/hotspot/agent.
CrudConfig agentsConfig() => CrudConfig(
  title: 'Agent',
  noun: 'Agent',
  icon: Icons.storefront_rounded,
  tone: Tone.accent,
  fetch: (_) => _api.get('/api/hotspot/agents'),
  listKey: 'agents',
  titleOf: (a) => str(a, 'name') ?? '-',
  subtitleOf: (a) => str(a, 'phone'),
  metaOf: (a) => [
    str(mapOf(a, 'router'), 'name'),
    if (mapOf(a, 'stats') != null) '${mapOf(mapOf(a, 'stats'), 'currentMonth')?['count'] ?? 0} terjual bulan ini',
  ].whereType<String>().join(' · '),
  trailingOf: (context, a) => AmountTrailing(amount: formatCurrency(numOf(a, 'balance')), pill: _activePill(a)),
  figureLabel: 'الرصيد',
  figureOf: (a) => formatCurrency(numOf(a, 'balance')),
  sectionsOf: (context, a) => [
    DetailSection(
      rows: [
        InfoRow('الهاتف', str(a, 'phone'), copyable: true),
        InfoRow('Email', str(a, 'email'), copyable: true),
        InfoRow('العنوان', str(a, 'address')),
        InfoRow('Router', str(mapOf(a, 'router'), 'name') ?? 'Semua router'),
        InfoRow('Saldo minimum', a['minBalance'] == null ? null : formatCurrency(numOf(a, 'minBalance'))),
        InfoRow('Terdaftar', formatDateOrNull(dateOf(a, 'createdAt'))),
        InfoRow('Status', a['isActive'] == false ? 'غير نشط' : 'نشط'),
      ],
    ),
  ],
  fields: (a) => [
    const FieldSpec('name', 'Nama agent', required: true),
    const FieldSpec('phone', 'No. HP (login agent)', type: FieldType.phone, required: true),
    const FieldSpec('email', 'Email', type: FieldType.email),
    const FieldSpec('address', 'العنوان', type: FieldType.multiline),
    FieldSpec('routerId', 'Router', type: FieldType.select, loadOptions: Lookups.routers, helper: 'Kosongkan: voucher agent berlaku di semua router.'),
    if (a != null) const FieldSpec('isActive', 'نشط', type: FieldType.toggle, initial: true),
  ],
  initialOf: (a) => {...a, 'routerId': mapOf(a, 'router')?['id'] ?? a['routerId']},
  create: CrudRoutes.postTo('/api/hotspot/agents'),
  update: CrudRoutes.putWithBodyId('/api/hotspot/agents'),
  delete: CrudRoutes.deleteWithQueryId('/api/hotspot/agents'),
  itemActions: [
    CommonActions.form(
      'تعديل Saldo',
      Icons.account_balance_wallet_rounded,
      fields: (a) => [
        FieldSpec.note('Saldo sekarang ${formatCurrency(numOf(a, 'balance'))}.'),
        const FieldSpec(
          'type',
          'Jenis',
          type: FieldType.select,
          required: true,
          initial: 'add',
          options: [('add', 'إضافة رصيد'), ('subtract', 'Kurangi saldo')],
        ),
        const FieldSpec('amount', 'Jumlah (Rp)', type: FieldType.integer, required: true, min: 1),
        const FieldSpec('note', 'ملاحظة'),
      ],
      submitLabel: 'حفظ',
      submit: (a, v) => _api.post('/api/hotspot/agents/balance', data: {'agentId': a['id'], ...v}),
      success: 'Saldo agent diperbarui.',
      kind: ActionKind.primary,
    ),
    CrudAction('Riwayat penjualan', Icons.receipt_long_rounded, (ctx, a) async {
      await Navigator.of(ctx).push(MaterialPageRoute(builder: (_) => AgentHistoryScreen(agent: a)));
      return false;
    }),
  ],
  bulkActions: [
    CrudAction('Aktifkan', Icons.play_circle_outline_rounded, (ctx, sel) async {
      for (final a in (sel['items'] as List).cast<Json>()) {
        await _api.put('/api/hotspot/agents', data: {'id': a['id'], 'isActive': true});
      }
      return true;
    }),
    CrudAction('Nonaktifkan', Icons.pause_circle_outline_rounded, (ctx, sel) async {
      for (final a in (sel['items'] as List).cast<Json>()) {
        await _api.put('/api/hotspot/agents', data: {'id': a['id'], 'isActive': false});
      }
      return true;
    }),
  ],
);

class AgentHistoryScreen extends StatefulWidget {
  const AgentHistoryScreen({super.key, required this.agent});
  final Json agent;

  @override
  State<AgentHistoryScreen> createState() => _AgentHistoryScreenState();
}

class _AgentHistoryScreenState extends State<AgentHistoryScreen> {
  DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  Json? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _data = null;
      _error = null;
    });
    try {
      final res = await _api.get('/api/hotspot/agents/${widget.agent['id']}/history', query: {'month': _month.month, 'year': _month.year});
      if (mounted) setState(() => _data = res is Map ? res.cast<String, dynamic>() : {});
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  void _shift(int months) {
    _month = DateTime(_month.year, _month.month + months);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final list = extractList(_data, listKey: 'sales');
    return Scaffold(
      appBar: AppBar(title: Text('Penjualan ${widget.agent['name'] ?? ''}'), actions: const [GuideAction()]),
      body: ListView(
        padding: EdgeInsets.fromLTRB(Gap.page, Gap.sm, Gap.page, listBottomPadding(context)),
        children: [
          Row(
            children: [
              IconButton(tooltip: 'Bulan sebelumnya', icon: const Icon(Icons.chevron_left_rounded), onPressed: () => _shift(-1)),
              Expanded(
                child: Center(
                  child: Text(formatDate(_month).split(' ').skip(1).join(' '), style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
              IconButton(tooltip: 'Bulan berikutnya', icon: const Icon(Icons.chevron_right_rounded), onPressed: () => _shift(1)),
            ],
          ),
          if (_error != null) Text(_error!, style: TextStyle(color: context.tone(Tone.danger))),
          if (_data == null && _error == null)
            const Padding(
              padding: EdgeInsets.all(Gap.xl),
              child: Center(child: CircularProgressIndicator()),
            ),
          if (_data != null) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(Gap.lg),
                child: Row(
                  children: [
                    Expanded(
                      child: LabeledFigure(label: 'Voucher terjual', value: '${_data!['count'] ?? list.length}', valueSize: 18),
                    ),
                    Expanded(
                      child: LabeledFigure(label: 'Komisi agent', value: formatCurrency(numOf(_data, 'total')), valueSize: 18),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: Gap.md),
            for (final h in list)
              Padding(
                padding: const EdgeInsets.only(bottom: Gap.sm),
                child: EntityTile(
                  icon: Icons.confirmation_number_rounded,
                  tone: Tone.success,
                  title: str(h, 'voucherCode') ?? '-',
                  subtitle: str(h, 'profileName'),
                  meta: formatDateTimeOrNull(dateOf(h, 'createdAt')),
                  trailing: Text('+${formatCurrency(numOf(h, 'amount'))}', style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

/// Voucher hotspot — mirrors /admin/hotspot/voucher.
CrudConfig vouchersConfig() {
  Json profileOf(Json v) => mapOf(v, 'profile') ?? const {};
  List<Json> sel(Json s) => (s['items'] as List).cast<Json>();

  return CrudConfig(
    title: 'Voucher Hotspot',
    noun: 'Voucher',
    icon: Icons.confirmation_number_rounded,
    fetch: (q) => _api.get('/api/hotspot/voucher', query: {...q}),
    listKey: 'vouchers',
    pageSize: 100,
    searchParam: 'search',
    searchHint: 'بحث في kode كرت أو batch',
    filters: const [('all', 'الكل'), ('WAITING', 'لم dipakai'), ('ACTIVE', 'نشط'), ('EXPIRED', 'Kedaluwarsa')],
    fetchLimitNote: 'Menampilkan maksimal 300 voucher terbaru. Gunakan pencarian untuk batch tertentu.',
    titleOf: (v) => str(v, 'code') ?? '-',
    subtitleOf: (v) => [str(profileOf(v), 'name'), str(v, 'batchCode')].whereType<String>().join(' · '),
    metaOf: (v) => [
      str(mapOf(v, 'agent'), 'name'),
      str(mapOf(v, 'router'), 'name'),
      if (v['expiresAt'] != null) 'Exp ${formatDateTimeOrNull(dateOf(v, 'expiresAt'))}',
    ].whereType<String>().join(' · '),
    toneOf: (v) => statusTone(str(v, 'status') ?? 'WAITING'),
    trailingOf: (context, v) => StatusPill.status(str(v, 'status') ?? 'WAITING'),
    figureLabel: 'Harga jual',
    figureOf: (v) => formatCurrency(numOf(profileOf(v), 'sellingPrice')),
    sectionsOf: (context, v) => [
      DetailSection(
        title: 'Login',
        rows: [
          InfoRow('Kode / Username', str(v, 'code'), copyable: true),
          InfoRow('Password', str(v, 'password') ?? 'Sama dengan kode', copyable: v['password'] != null),
          InfoRow('Masa berlaku', validityText(profileOf(v))),
        ],
      ),
      DetailSection(
        title: 'Pemakaian',
        rows: [
          InfoRow('Login pertama', formatDateTimeOrNull(dateOf(v, 'firstLoginAt'))),
          InfoRow('منتهي', formatDateTimeOrNull(dateOf(v, 'expiresAt'))),
          InfoRow('Dipakai oleh', str(v, 'lastUsedBy')),
        ],
      ),
      DetailSection(
        title: 'Asal',
        rows: [
          InfoRow('Batch', str(v, 'batchCode'), copyable: true),
          InfoRow('Router', str(mapOf(v, 'router'), 'name')),
          InfoRow('Agent', str(mapOf(v, 'agent'), 'name')),
          InfoRow('Dibuat', formatDateTimeOrNull(dateOf(v, 'createdAt'))),
        ],
      ),
    ],
    fields: (_) => [
      FieldSpec('profileId', 'الباقة', type: FieldType.select, required: true, loadOptions: Lookups.hotspotProfiles),
      const FieldSpec('quantity', 'عدد الكروت', type: FieldType.integer, required: true, initial: 10, min: 1, max: 25000),
      FieldSpec('routerId', 'الراوتر', type: FieldType.select, loadOptions: Lookups.routers, helper: 'اتركه فارغاً ليعمل على جميع الراوترات.'),
      FieldSpec('agentId', 'الوكيل', type: FieldType.select, loadOptions: Lookups.agents),
      const FieldSpec.section('تنسيق رمز الكرت'),
      const FieldSpec('prefix', 'البادئة (حروف إنجليزية وأرقام)', helper: 'يُسمح بالحروف الإنجليزية والأرقام والرموز (- _ .) مثل HS-'),
      const FieldSpec('codeLength', 'طول الرمز', type: FieldType.integer, initial: 6, min: 4, max: 16),
      const FieldSpec(
        'codeType',
        'نوع الأحرف والأرقام',
        type: FieldType.select,
        initial: 'alpha-upper',
        options: [
          ('alpha-upper', 'حروف إنجليزية كبيرة (ABCD)'),
          ('alpha-lower', 'حروف إنجليزية صغيرة (abcd)'),
          ('alpha-mixed', 'حروف إنجليزية مختلطة (AbCd)'),
          ('alpha-camel', 'حروف متناوبة (aBcD)'),
          ('numeric', 'أرقام إنجليزية فقط (1234)'),
          ('alphanumeric-upper', 'حروف كبيرة وأرقام (AB12)'),
          ('alphanumeric-lower', 'حروف صغيرة وأرقام (ab12)'),
          ('alphanumeric-mixed', 'حروف مختلطة وأرقام (Ab12)'),
        ],
      ),
      const FieldSpec(
        'voucherType',
        'نمط الدخول وكلمة المرور',
        type: FieldType.select,
        initial: 'same',
        options: [
          ('username-only', 'اسم المستخدم فقط'),
          ('same', 'اسم المستخدم وكلمة المرور متطابقان'),
          ('different', 'اسم المستخدم وكلمة المرور مختلفان'),
        ],
      ),
      const FieldSpec('lockMac', 'قفل على أول عنوان MAC', type: FieldType.toggle),
    ],
    createLabel: 'إنشاء كروت',
    create: (v) => _api.postLong('/api/hotspot/voucher', data: v),
    canEdit: (_) => false,
    delete: CrudRoutes.deleteById('/api/hotspot/voucher'),
    deleteMessage: (v) => 'سيتم حذف الكرت ${v['code']} من النظام وRADIUS.',
    itemActions: [
      CrudAction('مشاركة', Icons.share_rounded, (ctx, v) async {
        final p = profileOf(v);
        await Share.share(
          'Voucher internet ${str(p, 'name') ?? ''}\nKode: ${v['code']}${v['password'] != null ? '\nPassword: ${v['password']}' : ''}\nMasa berlaku: ${validityText(p)}',
        );
        return false;
      }),
      CrudAction('Cetak', Icons.print_rounded, (ctx, v) async {
        await showVoucherPrintSheet(ctx, [v]);
        return false;
      }),
      CrudAction('Kirim ke WhatsApp', Icons.chat_rounded, (ctx, v) => _sendWa(ctx, [v])),
      CrudAction(
        'حذف seluruh batch',
        Icons.delete_sweep_rounded,
        (ctx, v) async {
          final ok = await confirmAction(
            ctx,
            title: 'حذف الدفعة ${v['batchCode']}?',
            message: 'Semua voucher di batch ini dihapus.',
            confirmLabel: 'حذف batch',
            destructive: true,
          );
          if (!ok || !ctx.mounted) return false;
          return runAction(ctx, () => _api.delete('/api/hotspot/voucher', query: {'batchCode': v['batchCode']}), success: 'Batch dihapus.');
        },
        kind: ActionKind.danger,
        visible: (v) => v['batchCode'] != null,
      ),
    ],
    bulkActions: [
      CrudAction('Cetak', Icons.print_rounded, (ctx, s) async {
        await showVoucherPrintSheet(ctx, sel(s));
        return false;
      }),
      CrudAction('Kirim ke WhatsApp', Icons.chat_rounded, (ctx, s) => _sendWa(ctx, sel(s))),
      CrudAction(
        'تعديل profil / راوتر / agent',
        Icons.edit_rounded,
        (ctx, s) => openForm(
          ctx,
          title: 'تعديل ${sel(s).length} Voucher',
          fields: [
            const FieldSpec.note('Kosongkan yang tidak diubah.'),
            FieldSpec('profileId', 'Profil', type: FieldType.select, loadOptions: Lookups.hotspotProfiles),
            FieldSpec('routerId', 'Router', type: FieldType.select, loadOptions: Lookups.routers),
            const FieldSpec('clearRouter', 'Lepas dari router', type: FieldType.toggle),
            FieldSpec('agentId', 'Agent', type: FieldType.select, loadOptions: Lookups.agents),
            const FieldSpec('clearAgent', 'Lepas dari agent', type: FieldType.toggle),
          ],
          success: 'Voucher diperbarui.',
          onSubmit: (v) => _api.patch(
            '/api/hotspot/voucher',
            data: {
              'ids': [for (final x in sel(s)) x['id']],
              ...{
                for (final e in v.entries)
                  if (!isBlank(e.value) && e.value != false) e.key: e.value,
              },
            },
          ),
        ),
      ),
      CrudAction('حذف', Icons.delete_outline_rounded, (ctx, s) async {
        final ok = await confirmAction(
          ctx,
          title: 'حذف ${sel(s).length} Voucher?',
          message: 'Voucher dihapus dari sistem, RADIUS, dan MikroTik.',
          confirmLabel: 'حذف',
          destructive: true,
        );
        if (!ok || !ctx.mounted) return false;
        return runAction(
          ctx,
          () => _api.postLong(
            '/api/hotspot/voucher/delete-multiple',
            data: {
              'voucherIds': [for (final x in sel(s)) x['id']],
            },
          ),
          success: 'Voucher dihapus.',
        );
      }, kind: ActionKind.danger),
    ],
    toolbar: [
      CrudAction('Profil hotspot', Icons.wifi_rounded, (ctx, _) async {
        await CrudListScreen.open(ctx, hotspotProfilesConfig());
        return true;
      }),
      CrudAction('Template cetak', Icons.print_rounded, (ctx, _) async {
        await CrudListScreen.open(ctx, voucherTemplatesConfig());
        return false;
      }),
      CrudAction('Pesanan e-voucher', Icons.shopping_bag_rounded, (ctx, _) async {
        await CrudListScreen.open(ctx, evoucherOrdersConfig());
        return false;
      }),
      CrudAction('Impor dari CSV', Icons.upload_file_rounded, (ctx, _) async {
        Json? out;
        final ok = await openForm(
          ctx,
          title: 'Impor Voucher',
          submitLabel: 'اختر file CSV',
          fields: [
            const FieldSpec.note('File CSV berisi kolom "code" (satu kode per baris). Unduh template dari menu ini bila perlu.'),
            FieldSpec('profileId', 'Profil hotspot', type: FieldType.select, required: true, loadOptions: Lookups.hotspotProfiles),
            const FieldSpec('batchCode', 'Kode batch', hint: 'Kosongkan untuk dibuat otomatis'),
          ],
          onSubmit: (v) async {
            final res = await pickAndUpload(
              ctx,
              '/api/hotspot/voucher/bulk',
              extensions: ['csv'],
              fields: {'profileId': v['profileId'], if ((v['batchCode'] ?? '').toString().isNotEmpty) 'batchCode': v['batchCode']},
            );
            if (res == null) throw ApiException('لا يوجد file الذي diimpor.');
            out = res is Map ? mapOf(res.cast<String, dynamic>(), 'results') : null;
          },
        );
        if (ok && ctx.mounted) {
          final failed = numOf(out, 'failed');
          showToast(ctx, '${numOf(out, 'success')} voucher diimpor${failed > 0 ? ', $failed gagal (kode sudah ada atau baris kosong)' : ''}.');
        }
        return ok;
      }),
      CrudAction('Template impor CSV', Icons.grid_on_rounded, (ctx, _) async {
        await downloadAndShare(ctx, '/api/hotspot/voucher/bulk', 'template-voucher.csv', query: {'type': 'template'});
        return false;
      }),
      CrudAction('Ekspor Excel', Icons.ios_share_rounded, (ctx, _) async {
        await downloadAndShare(
          ctx,
          '/api/hotspot/voucher/export',
          'voucher-${DateTime.now().toIso8601String().substring(0, 10)}.xlsx',
          query: {'format': 'excel'},
        );
        return false;
      }),
      CommonActions.confirmPost(
        'متزامن ulang ke RADIUS',
        Icons.sync_rounded,
        (_) => '/api/hotspot/voucher/resync',
        confirm: 'Semua voucher ditulis ulang ke RADIUS dan router.',
        long: true,
      ),
      CommonActions.confirmPost('Perbarui status', Icons.update_rounded, (_) => '/api/hotspot/voucher/sync-status', long: true),
      CommonActions.confirmPost(
        'حذف الذي kedaluwarsa',
        Icons.auto_delete_rounded,
        (_) => '/api/hotspot/voucher/delete-expired',
        confirm: 'Semua voucher berstatus kedaluwarsa dihapus permanen.',
        kind: ActionKind.danger,
        long: true,
      ),
    ],
  );
}

Future<bool> _sendWa(BuildContext ctx, List<Json> vouchers) {
  return openForm(
    ctx,
    title: 'Kirim ${vouchers.length} Voucher',
    submitLabel: 'Kirim',
    fields: const [FieldSpec('phone', 'No. WhatsApp tujuan', type: FieldType.phone, required: true, hint: '08xxxxxxxxxx')],
    success: 'Voucher dikirim ke WhatsApp.',
    onSubmit: (v) => _api.post(
      '/api/hotspot/voucher/send-whatsapp',
      data: {
        'phone': v['phone'],
        'vouchers': [
          for (final x in vouchers)
            {
              'code': x['code'],
              'profileName': mapOf(x, 'profile')?['name'],
              'price': numOf(mapOf(x, 'profile'), 'sellingPrice'),
              'validity': validityText(mapOf(x, 'profile')),
            },
        ],
      },
    ),
  );
}

/// Pesanan e-voucher online — mirrors /admin/hotspot/evoucher.
CrudConfig evoucherOrdersConfig() => CrudConfig(
  title: 'Pesanan E-Voucher',
  noun: 'Pesanan',
  icon: Icons.shopping_bag_rounded,
  tone: Tone.violet,
  fetch: (_) => _api.get('/api/admin/evoucher/orders'),
  listKey: 'orders',
  filters: const [('all', 'الكل'), ('PENDING', 'قيد الانتظار'), ('PAID', 'Dibayar'), ('CANCELLED', 'إلغاء'), ('EXPIRED', 'Kedaluwarsa')],
  filterOf: (o) => str(o, 'status'),
  initialFilter: 'all',
  titleOf: (o) => str(o, 'customerName') ?? str(o, 'orderNumber') ?? '-',
  subtitleOf: (o) => [str(o, 'orderNumber'), str(mapOf(o, 'profile'), 'name')].whereType<String>().join(' · '),
  metaOf: (o) => [str(o, 'customerPhone'), formatDateTimeOrNull(dateOf(o, 'createdAt'))].whereType<String>().join(' · '),
  toneOf: (o) => statusTone(str(o, 'status') ?? ''),
  trailingOf: (context, o) => AmountTrailing(amount: formatCurrency(numOf(o, 'totalAmount')), pill: StatusPill.status(str(o, 'status') ?? '')),
  sectionsOf: (context, o) => [
    DetailSection(
      rows: [
        InfoRow('No. pesanan', str(o, 'orderNumber'), copyable: true),
        InfoRow('المشترك', str(o, 'customerName')),
        InfoRow('الهاتف', str(o, 'customerPhone'), copyable: true),
        InfoRow('Email', str(o, 'customerEmail')),
        InfoRow('الباقة', str(mapOf(o, 'profile'), 'name')),
        InfoRow('المبلغ', str(o, 'quantity')),
        InfoRow('Total', formatCurrency(numOf(o, 'totalAmount'))),
        InfoRow('Metode', str(o, 'paymentMethod') ?? str(o, 'paymentGateway')),
        InfoRow('Dibayar', formatDateTimeOrNull(dateOf(o, 'paidAt'))),
        InfoRow('Voucher', (o['vouchers'] as List?)?.whereType<Map>().map((v) => v['code']).join(', '), copyable: true),
      ],
    ),
  ],
  itemActions: [
    CommonActions.confirmPost(
      'إعادة إرسال كرت',
      Icons.send_rounded,
      (o) => '/api/admin/evoucher/orders/${o['id']}/resend',
      confirm: 'Kode كرت dikirim ulang ke مشترك.',
      visible: (o) => o['status'] == 'PAID',
    ),
    CommonActions.confirmPost(
      'Batalkan pesanan',
      Icons.cancel_rounded,
      (o) => '/api/admin/evoucher/orders/${o['id']}/cancel',
      confirm: 'Pesanan dibatalkan.',
      kind: ActionKind.danger,
      visible: (o) => o['status'] == 'PENDING',
    ),
  ],
  bulkActions: [
    CrudAction('حذف', Icons.delete_outline_rounded, (ctx, s) async {
      final ids = [for (final o in (s['items'] as List).cast<Json>()) o['id']];
      final ok = await confirmAction(
        ctx,
        title: 'حذف ${ids.length} Pesanan?',
        message: 'Riwayat pesanan dihapus permanen.',
        confirmLabel: 'حذف',
        destructive: true,
      );
      if (!ok || !ctx.mounted) return false;
      return runAction(ctx, () => _api.post('/api/admin/evoucher/orders/bulk-delete', data: {'orderIds': ids}), success: 'Pesanan dihapus.');
    }, kind: ActionKind.danger),
  ],
);
