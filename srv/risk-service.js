const cds = require("@sap/cds");

module.exports = cds.service.impl(async function(){
  const { Risks, BusinessPartners } = this.entities;

  // Ajustar criticality local
  this.after("READ", Risks, data => {
    const list = Array.isArray(data)? data : [data];
    for (let r of list) {
      r.criticality = (r.impact >= 100000 ? 1 : 2);
    }
  });

  // Conectar al servicio remoto
  const BPsrv = await cds.connect.to("API_BUSINESS_PARTNER");

  // Filtrar BPs vacíos
  this.on("READ", BusinessPartners, req => {
    req.query.where("LastName <> '' and FirstName <> ''");
    return BPsrv.transaction(req).send({
      query: req.query,
      headers:{ apikey: process.env.apikey }
    });
  });

  // Simular expand de bp en Risks
  this.on("READ", Risks, async (req, next) => {
    if (!req.query.SELECT.columns) return next();
    const idx = req.query.SELECT.columns.findIndex(c => c.expand && c.ref[0]==="bp");
    if (idx<0) return next();

    // Quitar el expand
    req.query.SELECT.columns.splice(idx,1);
    // Asegurar columna bp_BusinessPartner
    if (!req.query.SELECT.columns.some(c=>c.ref?.includes("bp_BusinessPartner"))) {
      req.query.SELECT.columns.push({ ref:["bp_BusinessPartner"] });
    }

    // Leer riesgos
    let res = await next();
    res = Array.isArray(res)? res : [res];

    // Para cada riesgo, traer su BP
    await Promise.all(res.map(async risk => {
      const bp = await BPsrv.transaction(req).send({
        query: SELECT.one(this.entities.BusinessPartners)
                     .where({ BusinessPartner: risk.bp_BusinessPartner })
                     .columns(["BusinessPartner","LastName","FirstName"]),
        headers:{ apikey: process.env.apikey }
      });
      risk.bp = bp;
    }));
    return res;
  });
});
