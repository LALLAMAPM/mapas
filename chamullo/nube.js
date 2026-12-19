/* nube.js — guarda los datos de la app en la planilla "Apps Nico · Datos" de Google.
   Imita la API de los artefactos (window.claude.use('db') y ('mcp')) para que el código de cada app no cambie. */
(function(){
  "use strict";
  var CFG = window.NUBE || {};
  var CLIENT_ID = '90882406227-rao2hurjvr20t5dde7duvv1n95osdlsu.apps.googleusercontent.com';
  var HOJA = '1t1-QmDyUx0VTfkF6NCLjEpaRiIeY6nzcKLzZlgcs510';
  var TAB = CFG.tab;
  var SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
  var API = 'https://sheets.googleapis.com/v4/spreadsheets/';
  var K = 'nube:' + TAB + ':';
  var REDIR = location.origin + location.pathname;

  function ls(k, v){
    try{
      if(v === undefined){ var s = localStorage.getItem(K + k); return s ? JSON.parse(s) : null; }
      if(v === null) localStorage.removeItem(K + k); else localStorage.setItem(K + k, JSON.stringify(v));
    }catch(e){ return null; }
  }
  function clon(o){ return o == null ? o : JSON.parse(JSON.stringify(o)); }

  /* ---------- ingreso con Google ---------- */
  (function leerVuelta(){
    var h = location.hash;
    if(h.indexOf('access_token=') < 0 && h.indexOf('error=') < 0) return;
    var p = {}; h.slice(1).split('&').forEach(function(x){ var i = x.indexOf('='); p[decodeURIComponent(x.slice(0,i))] = decodeURIComponent(x.slice(i+1)); });
    if(p.access_token){
      ls('tok', {t: p.access_token, exp: Date.now() + (+p.expires_in || 3600) * 1000 - 60000});
      ls('ok', true);
    } else if(p.error){ ls('silencio', Date.now()); }
    history.replaceState(null, '', REDIR);
  })();
  function token(){ var t = ls('tok'); return t && t.exp > Date.now() ? t.t : null; }
  function entrar(silencio){
    var u = 'https://accounts.google.com/o/oauth2/v2/auth?' + [
      'client_id=' + encodeURIComponent(CLIENT_ID),
      'redirect_uri=' + encodeURIComponent(REDIR),
      'response_type=token',
      'scope=' + encodeURIComponent(SCOPE),
      'include_granted_scopes=true',
      'login_hint=' + encodeURIComponent('nicolescanopm@gmail.com'),
      silencio ? 'prompt=none' : 'prompt=select_account'
    ].join('&');
    location.replace(u);
  }

  /* pantalla de entrada: solo la primera vez, o si Google pide volver a entrar */
  function pantallaEntrar(){
    if(!document.body){ document.addEventListener('DOMContentLoaded', pantallaEntrar); return; }
    if(document.getElementById('nubeIn')) return;
    var d = document.createElement('div');
    d.id = 'nubeIn';
    d.style.cssText = 'position:fixed;inset:0;z-index:999;background:#F7F1E3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;font-family:Manrope,-apple-system,sans-serif;color:#1A1611';
    d.innerHTML = '<div style="font-size:22px;font-weight:700;letter-spacing:-.02em">' + (CFG.nombre || document.title || 'App') + '</div>' +
      '<button type="button" style="border:0;border-radius:14px;padding:15px 22px;font:inherit;font-size:16px;font-weight:700;background:#C2410C;color:#FFFBF2;cursor:pointer">Entrar con Google</button>';
    d.querySelector('button').addEventListener('click', function(){ entrar(false); });
    (document.body || document.documentElement).appendChild(d);
  }
  function necesitaEntrar(){
    if(!navigator.onLine) return false;
    if(!ls('ok')){ pantallaEntrar(); return true; }
    var s = ls('silencio');
    if(s && Date.now() - s < 60000){ pantallaEntrar(); return true; }
    entrar(true);
    return true;
  }

  /* ---------- planilla ---------- */
  function pedir(metodo, ruta, cuerpo){
    var t = token();
    if(!t) return Promise.reject({code:'sin_token'});
    return fetch(API + HOJA + ruta, {
      method: metodo,
      headers: {'Authorization': 'Bearer ' + t, 'Content-Type': 'application/json'},
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    }).then(function(r){
      if(r.status === 401){ ls('tok', null); throw {code:'sin_token'}; }
      if(!r.ok) return r.text().then(function(x){ throw {code:'sheets_' + r.status, msg:x}; });
      return r.json();
    });
  }
  function pedirOtra(id, metodo, ruta, cuerpo){
    var t = token();
    if(!t) return Promise.reject({code:'not_granted'});
    return fetch(API + id + ruta, {
      method: metodo,
      headers: {'Authorization': 'Bearer ' + t, 'Content-Type': 'application/json'},
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    }).then(function(r){
      if(r.status === 401){ ls('tok', null); throw {code:'needs_reauth'}; }
      if(!r.ok) throw {code:'server_unavailable'};
      return r.json();
    });
  }

  /* ---------- datos en memoria ---------- */
  // docs: { "coleccion/id": {data, row} }
  var docs = ls('docs') || {};
  var cola = ls('cola') || [];   // escrituras pendientes: {k, data|null}
  var oyentes = [];
  var listo = false;

  function guardarLocal(){ ls('docs', docs); ls('cola', cola); }
  function avisar(){ oyentes.slice().forEach(function(o){ try{ o(); }catch(e){} }); }

  function cargar(){
    return pedir('GET', '/values/' + encodeURIComponent(TAB + '!A2:D')).then(function(r){
      var nuevo = {};
      (r.values || []).forEach(function(f, i){
        if(!f[0] || !f[1]) return;
        var d = null;
        try{ d = JSON.parse(f[2] || 'null'); }catch(e){}
        nuevo[f[0] + '/' + f[1]] = {data: d, row: i + 2};
      });
      // lo que todavía no se subió manda sobre lo que trae la planilla
      cola.forEach(function(c){
        var row = nuevo[c.k] ? nuevo[c.k].row : (docs[c.k] && docs[c.k].row);
        if(c.data === null){ if(nuevo[c.k]) nuevo[c.k].data = null; }
        else nuevo[c.k] = {data: c.data, row: row};
      });
      docs = nuevo;
      guardarLocal();
      listo = true;
      avisar();
    });
  }

  var subiendo = false;
  function subir(){
    if(subiendo || !cola.length || !token()) return;
    subiendo = true;
    var c = cola[0];
    var k = c.k, i = k.indexOf('/'), ruta = k.slice(0, i), id = k.slice(i + 1);
    var actual = docs[k];
    var fila = c.data === null ? ['', '', '', ''] : [ruta, id, JSON.stringify(c.data), new Date().toISOString()];
    var p;
    if(actual && actual.row){
      p = pedir('PUT', '/values/' + encodeURIComponent(TAB + '!A' + actual.row + ':D' + actual.row) + '?valueInputOption=RAW', {values: [fila]});
    } else if(c.data === null){
      p = Promise.resolve();
    } else {
      p = pedir('POST', '/values/' + encodeURIComponent(TAB + '!A1:D1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {values: [fila]})
        .then(function(r){
          var m = /![A-Z]+(\d+)/.exec((r.updates && r.updates.updatedRange) || '');
          if(m && docs[k]) docs[k].row = +m[1];
        });
    }
    p.then(function(){
      cola.shift();
      if(c.data === null && docs[k]) delete docs[k];
      guardarLocal();
      subiendo = false;
      subir();
    }, function(e){
      subiendo = false;
      if(e && e.code === 'sin_token') necesitaEntrar();
      else setTimeout(subir, 5000);
    });
  }

  function escribir(k, data){
    var prev = docs[k];
    if(data === null){ if(prev) prev.data = null; }
    else docs[k] = {data: clon(data), row: prev && prev.row};
    // si ya había una escritura pendiente del mismo documento, se reemplaza
    cola = cola.filter(function(c){ return c.k !== k; });
    cola.push({k: k, data: data === null ? null : clon(data)});
    guardarLocal();
    avisar();
    subir();
    return Promise.resolve();
  }

  /* ---------- API tipo artefacto ---------- */
  function snapDoc(k){
    var d = docs[k], i = k.lastIndexOf('/');
    var data = d && d.data != null ? d.data : null;
    return {id: k.slice(i + 1), exists: data !== null, data: function(){ return clon(data); }, metadata: {fromCache: false, hasPendingWrites: false}};
  }
  function DocRef(k){
    return {
      id: k.slice(k.lastIndexOf('/') + 1),
      set: function(data, opt){
        if(opt && opt.merge){ var p = (docs[k] && docs[k].data) || {}; data = Object.assign({}, p, data); }
        return escribir(k, data);
      },
      update: function(parcial){
        var p = docs[k] && docs[k].data;
        if(p == null) return Promise.reject({code:'not_found'});
        return escribir(k, Object.assign({}, p, clon(parcial)));
      },
      delete: function(){ return escribir(k, null); },
      get: function(){ return Promise.resolve(snapDoc(k)); },
      onSnapshot: function(cb){
        var f = function(){ cb(snapDoc(k)); };
        oyentes.push(f);
        if(listo) setTimeout(f, 0);
        return function(){ oyentes = oyentes.filter(function(o){ return o !== f; }); };
      }
    };
  }
  function Query(col, orden, lim, filtros){
    function lista(){
      var out = Object.keys(docs).filter(function(k){
        return k.slice(0, k.lastIndexOf('/')) === col && docs[k].data != null;
      }).map(function(k){ return snapDoc(k); });
      (filtros || []).forEach(function(f){
        out = out.filter(function(s){
          var v = s.data()[f[0]];
          return f[1] === '==' ? v === f[2] : f[1] === '!=' ? v !== f[2] : f[1] === '<' ? v < f[2] :
            f[1] === '<=' ? v <= f[2] : f[1] === '>' ? v > f[2] : f[1] === '>=' ? v >= f[2] : true;
        });
      });
      if(orden){
        var c = orden[0], s = orden[1] === 'desc' ? -1 : 1;
        out.sort(function(a, b){ var x = a.data()[c], y = b.data()[c]; return x === y ? 0 : (x < y ? -s : s); });
      }
      if(lim) out = out.slice(0, lim);
      return {docs: out, size: out.length, empty: !out.length, forEach: function(fn){ out.forEach(fn); }, metadata: {fromCache: false, hasPendingWrites: false}};
    }
    var q = {
      orderBy: function(c, dir){ return Query(col, [c, dir || 'asc'], lim, filtros); },
      limit: function(n){ return Query(col, orden, n, filtros); },
      where: function(c, op, v){ return Query(col, orden, lim, (filtros || []).concat([[c, op, v]])); },
      get: function(){ return Promise.resolve(lista()); },
      onSnapshot: function(cb){
        var f = function(){ cb(lista()); };
        oyentes.push(f);
        if(listo) setTimeout(f, 0);
        return function(){ oyentes = oyentes.filter(function(o){ return o !== f; }); };
      },
      doc: function(id){ return DocRef(col + '/' + id); },
      add: function(data){
        var id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        return escribir(col + '/' + id, data).then(function(){ return DocRef(col + '/' + id); });
      }
    };
    return q;
  }
  var db = {
    doc: function(path){ return DocRef(path); },
    collection: function(name){ return Query(name); }
  };

  /* Google Sheets: lo que antes hacía el conector, ahora va directo */
  var mcp = {
    callTool: function(server, tool, a){
      if(server !== 'Google Sheets') return Promise.reject({code:'not_granted'});
      a = a || {};
      var r = encodeURIComponent(a.range || ''), p;
      if(tool === 'get_values') p = pedirOtra(a.spreadsheetId, 'GET', '/values/' + r);
      else if(tool === 'update_values') p = pedirOtra(a.spreadsheetId, 'PUT', '/values/' + r + '?valueInputOption=USER_ENTERED', {values: a.values});
      else if(tool === 'append_values') p = pedirOtra(a.spreadsheetId, 'POST', '/values/' + r + ':append?valueInputOption=USER_ENTERED', {values: a.values});
      else return Promise.reject({code:'not_granted'});
      // el conector devolvía la respuesta dentro de "payload": se entrega de las dos formas
      return p.then(function(x){ return Object.assign({payload: x}, x); });
    }
  };

  window.claude = {
    use: function(what){
      if(what === 'db') return Promise.resolve(db);
      if(what === 'mcp') return Promise.resolve(mcp);
      return Promise.reject({code:'not_granted'});
    }
  };

  /* ---------- la app viene cifrada: se abre con la clave que está en tu planilla ---------- */
  var CLAVE = 'nube:clave';
  function b64(s){ var b = atob(s), u = new Uint8Array(b.length); for(var i=0;i<b.length;i++) u[i] = b.charCodeAt(i); return u; }
  function clave(){
    var c = null; try{ c = localStorage.getItem(CLAVE); }catch(e){}
    if(c) return Promise.resolve(c);
    return pedir('GET', '/values/' + encodeURIComponent('clave!A1')).then(function(r){
      var v = r.values && r.values[0] && r.values[0][0];
      if(!v) throw {code:'sin_clave'};
      try{ localStorage.setItem(CLAVE, v); }catch(e){}
      return v;
    });
  }
  function descifrar(k){
    return fetch('app.enc', {cache: 'no-cache'}).then(function(r){ if(!r.ok) throw {code:'sin_app'}; return r.arrayBuffer(); })
      .then(function(buf){
        return crypto.subtle.importKey('raw', b64(k), 'AES-GCM', false, ['decrypt']).then(function(key){
          var u = new Uint8Array(buf);
          return crypto.subtle.decrypt({name:'AES-GCM', iv: u.slice(0, 12)}, key, u.slice(12));
        });
      }).then(function(plano){ return new TextDecoder().decode(plano); });
  }
  /* lo que la app guardaba en el teléfono se copia la primera vez */
  function sembrarLocal(){
    Object.keys(docs).forEach(function(k){
      if(k.indexOf('local/') !== 0 || docs[k].data == null) return;
      var key = k.slice(6);
      try{ if(localStorage.getItem(key) === null) localStorage.setItem(key, String(docs[k].data)); }catch(e){}
    });
  }
  function oyentesFijos(){
    document.addEventListener('visibilitychange', function(){ if(!document.hidden) sincronizar(); });
    window.addEventListener('online', sincronizar);
  }
  var abierta = false;
  function abrir(){
    if(abierta) return;
    clave().then(descifrar).then(function(html){
      if(abierta) return;
      abierta = true;
      sembrarLocal();
      document.open(); document.write(html); document.close();
      oyentesFijos();
    }, function(e){
      if(e && e.code === 'sin_token') necesitaEntrar();
    });
  }

  /* ---------- arranque ---------- */
  if(Object.keys(docs).length){ listo = true; }
  function sincronizar(){
    if(!navigator.onLine) return Promise.resolve();
    if(!token()){ necesitaEntrar(); return Promise.resolve(); }
    return cargar().then(subir, function(e){ if(e && e.code === 'sin_token') necesitaEntrar(); });
  }
  var conClave = false; try{ conClave = !!localStorage.getItem(CLAVE); }catch(e){}
  if(!token()){
    // sin sesión: con internet se entra con Google (solo, si ya entraste antes); sin internet se abre lo guardado
    if(!necesitaEntrar() && conClave) abrir();
  } else if(!listo){
    // primera vez: se espera a tener los datos antes de abrir la app
    sincronizar().then(abrir, abrir);
  } else {
    abrir();
    sincronizar();
  }
  oyentesFijos();

  if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(function(){}); }
})();
