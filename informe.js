/* Pacas Store - informe PDF de cierre de período (usa jsPDF + autoTable) */
(function () {
  "use strict";
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var money = function (n) {
    return "RD$ " + (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var day = function (s) {
    if (!s) return "-";
    var p = String(s).slice(0, 10).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : String(s);
  };
  var stamp = function (iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  };
  // El PDF usa una fuente estándar: se quitan caracteres que no soporta (emojis, etc.)
  var clean = function (s) { return String(s == null ? "" : s).replace(/[^\x20-\x7E\u00A1-\u00FF]/g, "").trim(); };

  function build(rep) {
    var lib = window.jspdf;
    if (!lib || !lib.jsPDF) throw new Error("La librería jsPDF no está cargada.");
    var doc = new lib.jsPDF({ unit: "pt", format: "letter" });
    if (typeof doc.autoTable !== "function") throw new Error("El complemento autoTable no está cargado.");
    var W = doc.internal.pageSize.getWidth();
    var H = doc.internal.pageSize.getHeight();
    var M = 40;
    var open = !rep.end;

    // ---- Encabezado
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, W, 86, "F");
    doc.setFillColor(49, 94, 251);
    doc.rect(0, 86, W, 4, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(21);
    doc.text("Pacas Store", M, 38);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.text("Informe del per\u00EDodo #" + rep.number + (open ? " (en curso)" : ""), M, 58);
    doc.setFontSize(9);
    doc.text("Desde: " + (rep.start ? stamp(rep.start) : "inicio del sistema"), W - M, 38, { align: "right" });
    doc.text("Hasta: " + (open ? "en curso (informe parcial)" : stamp(rep.end)), W - M, 54, { align: "right" });

    var y = 118;
    var ensure = function (need) {
      if (y > H - need) { doc.addPage(); y = 50; }
    };
    var title = function (t) {
      ensure(110);
      doc.setTextColor(23, 32, 51);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text(t, M, y);
      y += 10;
    };
    var table = function (head, body, opts) {
      opts = opts || {};
      doc.autoTable({
        startY: y,
        head: head ? [head] : undefined,
        body: body,
        foot: opts.foot ? [opts.foot] : undefined,
        showFoot: "lastPage",
        margin: { left: M, right: M, bottom: 50 },
        theme: opts.theme || "striped",
        styles: { font: "helvetica", fontSize: 9, cellPadding: 5, textColor: [23, 32, 51], overflow: "linebreak" },
        headStyles: { fillColor: opts.color || [10, 10, 10], textColor: [255, 255, 255], fontStyle: "bold" },
        footStyles: { fillColor: [238, 241, 247], textColor: [23, 32, 51], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [247, 248, 251] },
        columnStyles: opts.cols || {},
        didParseCell: opts.didParseCell
      });
      y = doc.lastAutoTable.finalY + 24;
    };
    var none = function (msg) {
      doc.setTextColor(120, 131, 151);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9);
      doc.text(msg, M, y + 8);
      y += 34;
    };

    // ---- Resumen del dinero
    title("Resumen del dinero");
    var last = 3;
    table(null, [
      ["Dinero inicial", money(rep.initialMoney)],
      ["Dinero cobrado en el per\u00EDodo", "+ " + money(rep.collected)],
      ["Gastos, p\u00E9rdidas y pagos", "- " + money(rep.expensesTotal)],
      [open ? "DINERO DISPONIBLE" : "DINERO ENTREGADO", money(rep.available)]
    ], {
      theme: "grid",
      cols: { 0: { cellWidth: 300 }, 1: { halign: "right", fontStyle: "bold" } },
      didParseCell: function (d) {
        if (d.section === "body" && d.row.index === last) {
          d.cell.styles.fillColor = [10, 10, 10];
          d.cell.styles.textColor = [255, 255, 255];
          d.cell.styles.fontSize = 11;
        }
        if (d.section === "body" && d.row.index === 2 && d.column.index === 1) {
          d.cell.styles.textColor = [193, 59, 59];
        }
      }
    });

    // ---- Resumen de ventas
    title("Resumen de ventas del per\u00EDodo");
    table(null, [
      ["Ventas registradas", String(rep.salesCount)],
      ["Total vendido", money(rep.soldTotal)],
      ["Pendiente por cobrar de estas ventas", money(rep.pendingPeriod)],
      ["Deudas pendientes totales al cierre (incluye per\u00EDodos anteriores)", money(rep.openDebtsTotal)]
    ], { theme: "grid", cols: { 0: { cellWidth: 380 }, 1: { halign: "right", fontStyle: "bold" } } });

    // ---- Ventas
    title("Ventas");
    var sales = rep.sales || [];
    if (sales.length) {
      var sumSold = 0, sumPaid = 0, sumBal = 0;
      sales.forEach(function (s) { sumSold += s.sold; sumPaid += s.paid; sumBal += s.balance; });
      table(["Fecha", "Cliente", "Total vendido", "Cobrado", "Pendiente", "Estado"],
        sales.map(function (s) { return [day(s.date), clean(s.client), money(s.sold), money(s.paid), money(s.balance), clean(s.status)]; }),
        { foot: ["", "TOTAL", money(sumSold), money(sumPaid), money(sumBal), ""], cols: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } } });
    } else none("No hubo ventas en este per\u00EDodo.");

    // ---- Pagos
    title("Pagos recibidos");
    var pays = rep.payments || [];
    if (pays.length) {
      table(["Fecha", "Cliente", "Nota", "Monto"],
        pays.map(function (p) { return [day(p.date), clean(p.client), clean(p.note) + (p.prev ? (p.note ? " " : "") + "(deuda de per\u00EDodo anterior)" : ""), money(p.amount)]; }),
        { foot: ["", "", "TOTAL COBRADO", money(rep.collected)], color: [18, 128, 91], cols: { 3: { halign: "right" } } });
    } else none("No se recibieron pagos en este per\u00EDodo.");

    // ---- Gastos
    title("Gastos, p\u00E9rdidas y pagos");
    var exps = rep.expenses || [];
    if (exps.length) {
      table(["Fecha", "Concepto", "Tipo", "Monto"],
        exps.map(function (x) { return [day(x.date), clean(x.concept), clean(x.kind), "- " + money(x.amount)]; }),
        { foot: ["", "", "TOTAL", "- " + money(rep.expensesTotal)], color: [193, 59, 59], cols: { 3: { halign: "right" } } });
    } else none("No se registraron gastos en este per\u00EDodo.");

    // ---- Deudas abiertas
    title("Deudas pendientes al " + (open ? "momento del informe" : "cierre"));
    var debts = rep.openDebts || [];
    if (debts.length) {
      table(["Cliente", "Fecha venta", "Total", "Abonado", "Debe"],
        debts.map(function (d) {
          return [clean(d.client) + (d.prev ? " (per\u00EDodo anterior)" : ""), day(d.date), money(d.total), money(d.paid), money(d.balance)];
        }),
        { foot: ["", "", "", "TOTAL", money(rep.openDebtsTotal)], color: [193, 59, 59], cols: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right", textColor: [193, 59, 59] } } });
    } else none("No hay deudas pendientes.");

    // ---- Pie de página
    var pages = doc.getNumberOfPages();
    for (var i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setDrawColor(223, 228, 237);
      doc.line(M, H - 34, W - M, H - 34);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(120, 131, 151);
      doc.text("Pacas Store \u00B7 Informe del per\u00EDodo #" + rep.number + " \u00B7 Generado el " + stamp(new Date().toISOString()), M, H - 20);
      doc.text("P\u00E1gina " + i + " de " + pages, W - M, H - 20, { align: "right" });
    }
    return doc;
  }

  function fileName(rep) {
    return "Informe-periodo-" + rep.number + (rep.end ? "" : "-parcial") + "-Pacas-Store.pdf";
  }

  window.PeriodPDF = {
    build: build,
    fileName: fileName,
    download: function (rep) { build(rep).save(fileName(rep)); }
  };
})();
