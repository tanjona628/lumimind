import { JSDOM } from 'jsdom';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extraireGraphiquesXlsx } from './xlsx-chart-parser';

const NAMESPACE_CHART =
  'http://schemas.openxmlformats.org/drawingml/2006/chart';
const NAMESPACE_DRAWING =
  'http://schemas.openxmlformats.org/drawingml/2006/main';
const NAMESPACE_RELATIONSHIPS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NAMESPACE_PACKAGE_RELATIONSHIPS =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const NAMESPACE_SPREADSHEET =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NAMESPACE_SPREADSHEET_DRAWING =
  'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';

beforeEach(() => {
  vi.stubGlobal('DOMParser', new JSDOM('').window.DOMParser);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('extraireGraphiquesXlsx', () => {
  it('associates a cached Excel chart with its worksheet', () => {
    const archive = zipSync({
      'xl/workbook.xml': strToU8(
        `<workbook xmlns="${NAMESPACE_SPREADSHEET}" xmlns:r="${NAMESPACE_RELATIONSHIPS}">` +
          '<sheets><sheet name="Ventes" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        `<Relationships xmlns="${NAMESPACE_PACKAGE_RELATIONSHIPS}">` +
          '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet xmlns="${NAMESPACE_SPREADSHEET}" xmlns:r="${NAMESPACE_RELATIONSHIPS}">` +
          '<sheetData/><drawing r:id="rIdDrawing"/></worksheet>',
      ),
      'xl/worksheets/_rels/sheet1.xml.rels': strToU8(
        `<Relationships xmlns="${NAMESPACE_PACKAGE_RELATIONSHIPS}">` +
          '<Relationship Id="rIdDrawing" Target="../drawings/drawing1.xml"/></Relationships>',
      ),
      'xl/drawings/drawing1.xml': strToU8(
        `<xdr:wsDr xmlns:xdr="${NAMESPACE_SPREADSHEET_DRAWING}" ` +
          `xmlns:c="${NAMESPACE_CHART}" xmlns:r="${NAMESPACE_RELATIONSHIPS}">` +
          '<xdr:twoCellAnchor><xdr:graphicFrame><xdr:graphic><xdr:graphicData>' +
          '<c:chart r:id="rIdChart"/></xdr:graphicData></xdr:graphic></xdr:graphicFrame>' +
          '</xdr:twoCellAnchor></xdr:wsDr>',
      ),
      'xl/drawings/_rels/drawing1.xml.rels': strToU8(
        `<Relationships xmlns="${NAMESPACE_PACKAGE_RELATIONSHIPS}">` +
          '<Relationship Id="rIdChart" Target="../charts/chart1.xml"/></Relationships>',
      ),
      'xl/charts/chart1.xml': strToU8(
        `<c:chartSpace xmlns:c="${NAMESPACE_CHART}" xmlns:a="${NAMESPACE_DRAWING}">` +
          '<c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Ventes mensuelles</a:t></a:r>' +
          '</a:p></c:rich></c:tx></c:title><c:plotArea><c:barChart><c:barDir val="col"/>' +
          '<c:ser><c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>Chiffre</c:v></c:pt>' +
          '</c:strCache></c:strRef></c:tx><c:cat><c:strRef><c:strCache>' +
          '<c:pt idx="0"><c:v>Janvier</c:v></c:pt><c:pt idx="1"><c:v>Février</c:v></c:pt>' +
          '</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:numCache>' +
          '<c:pt idx="0"><c:v>12</c:v></c:pt><c:pt idx="1"><c:v>24</c:v></c:pt>' +
          '</c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea>' +
          '</c:chart></c:chartSpace>',
      ),
    });
    const buffer = archive.buffer.slice(
      archive.byteOffset,
      archive.byteOffset + archive.byteLength,
    );

    const resultat = extraireGraphiquesXlsx(buffer);

    expect(resultat.bySheet.Ventes).toMatchObject([
      {
        title: 'Ventes mensuelles',
        type: 'bar',
        labels: ['Janvier', 'Février'],
        series: [{ label: 'Chiffre', values: [12, 24] }],
        horizontal: false,
      },
    ]);
    expect(resultat.unsupportedBySheet).toEqual({});
  });

  it('keeps area and line series from a combined control chart', () => {
    const categoryCache =
      '<c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>1</c:v></c:pt>' +
      '<c:pt idx="1"><c:v>2</c:v></c:pt></c:strCache>';
    const numericCache = (first: number, second: number) =>
      `<c:numCache><c:ptCount val="2"/><c:pt idx="0"><c:v>${first}</c:v></c:pt>` +
      `<c:pt idx="1"><c:v>${second}</c:v></c:pt></c:numCache>`;
    const areaSeries = (label: string, value: number, color: string) =>
      `<c:ser><c:tx><c:v>${label}</c:v></c:tx>` +
      `<c:cat><c:strRef>${categoryCache}</c:strRef></c:cat>` +
      `<c:val><c:numRef>${numericCache(value, value)}</c:numRef></c:val>` +
      `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr></c:ser>`;
    const chartXml =
      `<c:chartSpace xmlns:c="${NAMESPACE_CHART}" xmlns:a="${NAMESPACE_DRAWING}">` +
      '<c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Carte de contrôle</a:t>' +
      '</a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:layout>' +
      '</c:layout><c:areaChart><c:grouping val="stacked"/>' +
      areaSeries('Zone rouge inférieure', 4, 'FFA8A8') +
      areaSeries('Zone verte', 11, '80E0A8') +
      areaSeries('Zone rouge supérieure', 2, 'FFA8A8') +
      '<c:axId val="1"/></c:areaChart>' +
      '<c:lineChart><c:ser><c:tx><c:v>Mesure</c:v></c:tx>' +
      `<c:cat><c:strRef>${categoryCache}</c:strRef></c:cat>` +
      `<c:val><c:numRef>${numericCache(12, 14)}</c:numRef></c:val>` +
      '<c:spPr><a:ln><a:solidFill><a:schemeClr val="accent1"/>' +
      '</a:solidFill><a:prstDash val="dash"/></a:ln></c:spPr>' +
      '<c:marker><c:symbol val="circle"/></c:marker></c:ser>' +
      '<c:axId val="1"/></c:lineChart></c:plotArea></c:chart></c:chartSpace>';
    const archive = zipSync({
      'xl/workbook.xml': strToU8(
        `<workbook xmlns="${NAMESPACE_SPREADSHEET}" xmlns:r="${NAMESPACE_RELATIONSHIPS}">` +
          '<sheets><sheet name="Ventes" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        `<Relationships xmlns="${NAMESPACE_PACKAGE_RELATIONSHIPS}">` +
          '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet xmlns="${NAMESPACE_SPREADSHEET}" xmlns:r="${NAMESPACE_RELATIONSHIPS}">` +
          '<sheetData/><drawing r:id="rIdDrawing"/></worksheet>',
      ),
      'xl/worksheets/_rels/sheet1.xml.rels': strToU8(
        `<Relationships xmlns="${NAMESPACE_PACKAGE_RELATIONSHIPS}">` +
          '<Relationship Id="rIdDrawing" Target="../drawings/drawing1.xml"/></Relationships>',
      ),
      'xl/drawings/drawing1.xml': strToU8(
        `<xdr:wsDr xmlns:xdr="${NAMESPACE_SPREADSHEET_DRAWING}" ` +
          `xmlns:c="${NAMESPACE_CHART}" xmlns:r="${NAMESPACE_RELATIONSHIPS}">` +
          '<xdr:twoCellAnchor><xdr:graphicFrame><xdr:graphic><xdr:graphicData>' +
          '<c:chart r:id="rIdChart"/></xdr:graphicData></xdr:graphic></xdr:graphicFrame></xdr:twoCellAnchor>' +
          '</xdr:wsDr>',
      ),
      'xl/drawings/_rels/drawing1.xml.rels': strToU8(
        `<Relationships xmlns="${NAMESPACE_PACKAGE_RELATIONSHIPS}">` +
          '<Relationship Id="rIdChart" Target="../charts/chart1.xml"/></Relationships>',
      ),
      'xl/charts/chart1.xml': strToU8(chartXml),
      'xl/theme/theme1.xml': strToU8(
        `<a:theme xmlns:a="${NAMESPACE_DRAWING}"><a:themeElements><a:clrScheme>` +
          '<a:dk1><a:srgbClr val="000000"/></a:dk1>' +
          '<a:accent1><a:srgbClr val="156082"/></a:accent1>' +
          '</a:clrScheme></a:themeElements></a:theme>',
      ),
    });
    const buffer = archive.buffer.slice(
      archive.byteOffset,
      archive.byteOffset + archive.byteLength,
    );

    const resultat = extraireGraphiquesXlsx(buffer);

    expect(resultat.bySheet.Ventes).toMatchObject([
      {
        title: 'Carte de contrôle',
        type: 'line',
        labels: ['1', '2'],
        series: [
          {
            label: 'Zone rouge inférieure',
            type: 'line',
            filled: true,
            fillTarget: 'origin',
            color: '#FFA8A8',
            values: [4, 4],
          },
          {
            label: 'Zone verte',
            filled: true,
            fillTarget: 0,
            values: [15, 15],
          },
          {
            label: 'Zone rouge supérieure',
            filled: true,
            fillTarget: 1,
            values: [17, 17],
          },
          {
            label: 'Mesure',
            type: 'line',
            color: '#156082',
            borderDash: [6, 4],
            pointRadius: 3,
            values: [12, 14],
          },
        ],
      },
    ]);
    expect(resultat.unsupportedBySheet).toEqual({});
  });
});
