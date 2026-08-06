/* Perfect Dental — comportements du site
   Amélioration progressive : tout ce qui suit est optionnel. Sans JavaScript la
   page reste entièrement lisible, navigable et le formulaire s'envoie toujours. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Active les styles d'apparition au défilement. Sans JS le contenu reste visible.
  document.documentElement.classList.add('js');

  document.addEventListener('DOMContentLoaded', function () {

    /* ------------------------------------------------- animation d'ouverture
       Le logo tourne pendant que la page se charge, puis le voile se lève.
       Elle ne joue qu'une fois par session : la revoir à chaque page serait
       pénible pour quelqu'un qui navigue entre l'accueil et le contact. */
    (function () {
      var intro = document.getElementById('intro');
      if (!intro) return;

      var KEY = 'pdIntroVue';
      var dejaVue = false;
      try { dejaVue = sessionStorage.getItem(KEY) === '1'; } catch (e) { /* mode privé */ }

      if (dejaVue || reduceMotion) {
        if (intro.parentNode) intro.parentNode.removeChild(intro);
        return;
      }

      var MIN = 1200;   // durée plancher, pour ne pas juste faire clignoter
      var MAX = 2000;   // durée plafond : on n'attend pas les images qui traînent
      var debut = Date.now();
      var fini = false;

      function lever() {
        if (fini) return;
        fini = true;
        intro.classList.add('is-out');
        document.documentElement.style.overflow = '';
        try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* mode privé */ }
        setTimeout(function () {
          if (intro.parentNode) intro.parentNode.removeChild(intro);
        }, 650);
      }

      document.documentElement.style.overflow = 'hidden';

      function quandPret() {
        setTimeout(lever, Math.max(0, MIN - (Date.now() - debut)));
      }
      if (document.readyState === 'complete') quandPret();
      else window.addEventListener('load', quandPret);
      setTimeout(lever, MAX);

      // On doit toujours pouvoir passer l'animation.
      intro.addEventListener('click', lever);
      window.addEventListener('keydown', function passer() {
        lever();
        window.removeEventListener('keydown', passer);
      });
    })();

    /* ---------------------------------------------------------------- année */
    var yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    /* ------------------------------------------------------- menu mobile */
    var toggle = document.getElementById('navToggle');
    var navWrap = document.getElementById('primaryNav');

    function setNav(open) {
      if (!toggle || !navWrap) return;
      navWrap.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    }

    if (toggle && navWrap) {
      toggle.addEventListener('click', function () {
        setNav(toggle.getAttribute('aria-expanded') !== 'true');
      });
      navWrap.addEventListener('click', function (e) {
        if (e.target.closest('a')) setNav(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
          setNav(false);
          toggle.focus();
        }
      });
      // Le tiroir n'existe qu'en dessous de 900 px — on nettoie si la fenêtre s'agrandit.
      window.matchMedia('(min-width: 901px)').addEventListener('change', function (e) {
        if (e.matches) setNav(false);
      });
    }

    /* ------------------- en-tête au défilement + barre de progression -------
       Les deux réagissent au même événement : une seule fonction, appelée au
       rythme de l'affichage plutôt qu'à chaque pixel parcouru. */
    var header = document.getElementById('siteHeader');
    var barre = document.getElementById('progression');
    var enAttente = false;

    function majDefilement() {
      if (header) header.classList.toggle('scrolled', window.scrollY > 8);
      if (barre) {
        var doc = document.documentElement;
        var course = doc.scrollHeight - doc.clientHeight;
        var part = course > 0 ? Math.min(1, Math.max(0, window.scrollY / course)) : 0;
        barre.style.transform = 'scaleX(' + part + ')';
      }
      enAttente = false;
    }

    window.addEventListener('scroll', function () {
      if (enAttente) return;
      enAttente = true;
      window.requestAnimationFrame(majDefilement);
    }, { passive: true });
    window.addEventListener('resize', majDefilement, { passive: true });
    majDefilement();

    /* ------------------------------------------ apparition au défilement */
    var revealables = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window) || reduceMotion) {
      revealables.forEach(function (el) { el.classList.add('in'); });
    } else {
      var revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          // Un défilement rapide peut faire passer un élément entre deux frames
          // de l'observateur : on révèle aussi ce qui est déjà remonté au-dessus,
          // sinon il resterait invisible pour toujours.
          var passed = entry.boundingClientRect.top < 0;
          if (!entry.isIntersecting && !passed) return;
          entry.target.classList.add('in');
          revealObserver.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
      revealables.forEach(function (el) { revealObserver.observe(el); });
    }

    /* ------------------------------------------------- carrousel des avis */
    (function () {
      var piste = document.getElementById('avisPiste');
      if (!piste) return;

      var items = Array.prototype.slice.call(piste.children);
      var points = document.getElementById('avisPoints');
      var carrousel = piste.closest('.carrousel');
      var prev = carrousel.querySelector('.carrousel-nav.prev');
      var suivant = carrousel.querySelector('.carrousel-nav.next');
      if (items.length < 2) {
        // Un seul avis : ni flèches ni pastilles à afficher.
        if (prev) prev.hidden = true;
        if (suivant) suivant.hidden = true;
        items[0] && items[0].classList.add('est-actif');
        return;
      }

      var index = 0;
      var pastilles = [];

      items.forEach(function (item, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-label', 'Avis ' + (i + 1) + ' sur ' + items.length);
        b.addEventListener('click', function () { aller(i); });
        points.appendChild(b);
        pastilles.push(b);
      });

      function aller(i) {
        index = (i + items.length) % items.length;
        piste.style.transform = 'translateX(' + (-index * 100) + '%)';
        items.forEach(function (el, k) {
          el.classList.toggle('est-actif', k === index);
          // Les avis hors écran ne doivent pas être lus ni tabulables.
          el.setAttribute('aria-hidden', String(k !== index));
        });
        pastilles.forEach(function (b, k) {
          b.setAttribute('aria-selected', String(k === index));
        });
      }

      prev.addEventListener('click', function () { aller(index - 1); });
      suivant.addEventListener('click', function () { aller(index + 1); });

      carrousel.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); aller(index - 1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); aller(index + 1); }
      });

      // Balayage horizontal sur mobile
      var x0 = null;
      piste.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      piste.addEventListener('touchend', function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 45) aller(index + (dx < 0 ? 1 : -1));
        x0 = null;
      }, { passive: true });

      aller(0);
    })();

    /* ------------------------------- surlignage du menu selon la section */
    var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav a[href^="#"]'));
    var sections = navLinks
      .map(function (a) { return document.querySelector(a.getAttribute('href')); })
      .filter(Boolean);

    if (sections.length && 'IntersectionObserver' in window) {
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          navLinks.forEach(function (a) {
            var on = a.getAttribute('href') === '#' + entry.target.id;
            a.classList.toggle('active', on);
            if (on) { a.setAttribute('aria-current', 'true'); }
            else { a.removeAttribute('aria-current'); }
          });
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      sections.forEach(function (s) { spy.observe(s); });
    }

    /* -------------------------------------------------- formulaire de contact */
    var form = document.getElementById('contactForm');
    if (form) {
      var statusEl = document.getElementById('formStatus');
      var submitBtn = document.getElementById('submitBtn');

      var rules = {
        name: function (v) { return v.length >= 2; },
        // Le téléphone est le seul moyen de rappeler le patient : il est
        // obligatoire. 8 chiffres minimum une fois les séparateurs retirés,
        // ce qui couvre 05 23 28 59 97 comme +212 523 28 59 97.
        phone: function (v) { return /^[\d\s()+.-]+$/.test(v) && v.replace(/\D/g, '').length >= 8; }
      };

      function fieldOk(input) {
        var rule = rules[input.name];
        if (!rule) return true;
        var valid = rule(input.value.trim());
        var err = document.getElementById(input.id + '-err');
        input.setAttribute('aria-invalid', String(!valid));
        if (err) err.hidden = valid;
        return valid;
      }

      ['name', 'phone'].forEach(function (id) {
        var input = document.getElementById(id);
        if (!input) return;
        // Validation à la sortie du champ, puis correction en direct une fois touché.
        input.addEventListener('blur', function () { fieldOk(input); });
        input.addEventListener('input', function () {
          if (input.getAttribute('aria-invalid') === 'true') fieldOk(input);
        });
      });

      function setStatus(msg, kind) {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.className = 'form-status' + (kind ? ' ' + kind : '');
      }

      function rendreLeBouton() {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
        submitBtn.textContent = 'Envoyer la demande';
      }

      /* Les places du jour sont prises. Le formulaire reste ouvert : la demande
         sera enregistrée et traitée le lendemain. On le dit avant la saisie
         plutôt qu'après, pour que personne ne soit surpris du délai. */
      var pourDemain = false;
      function signalerReport(message) {
        pourDemain = true;
        if (message) setStatus(message, 'info');
      }

      /* Remet les valeurs saisies après un refus survenu une fois le formulaire
         vidé : on ne fait pas retaper son nom à quelqu'un qu'on éconduit. */
      function restaurer(data) {
        ['name', 'phone', 'reason', 'message'].forEach(function (id) {
          var champ = document.getElementById(id);
          if (champ && data[id] != null) champ.value = data[id];
        });
      }

      /* Vérification du quota au chargement, en arrière-plan : elle peut mettre
         plusieurs secondes sans que personne n'attende devant son écran. En cas
         d'échec on ne dit rien — l'envoi tranchera de toute façon. */
      var envoiCommence = false;
      (function () {
        var endpoint = (form.dataset.endpoint || '').trim();
        if (!endpoint || !('fetch' in window)) return;
        fetch(endpoint)
          .then(function (res) { return res.json(); })
          .then(function (info) {
            // Réponse arrivée après un envoi déjà parti : elle date d'avant,
            // c'est la réponse à l'envoi qui fait foi.
            if (envoiCommence) return;
            if (info && info.restant === 0) signalerReport(info.message);
          })
          .catch(function () { /* silence : le serveur tranchera à l'envoi */ });
      })();

      function mailtoFallback(data) {
        var lines = [
          'Nom : ' + data.name,
          'Téléphone : ' + (data.phone || 'non renseigné'),
          'Motif : ' + data.reason,
          '',
          'Message :',
          data.message || '(aucun)'
        ].join('\r\n');

        window.location.href = 'mailto:perfectdental21@gmail.com'
          + '?subject=' + encodeURIComponent('Demande de rendez-vous de ' + data.name)
          + '&body=' + encodeURIComponent(lines);

        setStatus('Ouverture de votre messagerie pour envoyer la demande. Si rien ne se passe, appelez-nous au 05 23 28 59 97.', 'ok');
      }

      form.addEventListener('submit', function (e) {
        e.preventDefault();

        // Pot de miel : un champ caché rempli = un robot. On simule le succès sans rien envoyer.
        if (form.website && form.website.value) {
          setStatus('Merci — votre demande a bien été envoyée.', 'ok');
          return;
        }

        var fields = ['name', 'phone'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
        var firstBad = null;
        fields.forEach(function (input) {
          if (!fieldOk(input) && !firstBad) firstBad = input;
        });

        if (firstBad) {
          setStatus('Merci de corriger les champs signalés puis de réessayer.', 'bad');
          firstBad.focus();
          return;
        }

        var data = {
          name: document.getElementById('name').value.trim(),
          phone: document.getElementById('phone').value.trim(),
          reason: document.getElementById('reason').value,
          message: document.getElementById('message').value.trim()
        };

        var endpoint = (form.dataset.endpoint || '').trim();
        if (!endpoint) { mailtoFallback(data); return; }

        envoiCommence = true;
        submitBtn.disabled = true;
        submitBtn.setAttribute('aria-busy', 'true');
        submitBtn.textContent = 'Envoi en cours…';
        setStatus('Envoi de votre demande…');

        // Google met de 2 à 30 secondes à répondre — y compris, mesures à
        // l'appui, pour une requête qui ne touche même pas à la feuille. C'est
        // sa plateforme, pas le script : rien à optimiser de notre côté.
        // On confirme donc au bout de GRACE ms sans attendre sa réponse, et on
        // corrige le message dans le rare cas où il finit par refuser.
        var GRACE = 1500;
        var repondu = false;   // le serveur a tranché
        var confirme = false;  // la confirmation optimiste est déjà affichée

        // La référence n'est plus annoncée au visiteur : Google met parfois plus
        // de trente secondes à répondre, si bien qu'elle arrivait une fois sur
        // deux — le même envoi affichait tantôt un numéro, tantôt rien. Elle
        // reste inscrite dans la feuille, où elle sert vraiment. Le message est
        // donc complet et définitif dès la première seconde.
        function confirmer() {
          var prenom = data.name.split(' ')[0];
          setStatus(pourDemain
            ? 'Merci ' + prenom + ' — les rendez-vous d\'aujourd\'hui sont déjà pris. '
              + 'Votre demande est enregistrée pour DEMAIN : nous vous rappelons demain '
              + 'pour fixer l\'heure.'
            : 'Merci ' + prenom + ' — votre demande est bien enregistrée pour AUJOURD\'HUI. '
              + 'Nous vous rappelons dans la journée pour fixer l\'heure.', 'ok');
        }

        var optimiste = setTimeout(function () {
          if (repondu) return;
          confirme = true;
          form.reset();
          rendreLeBouton();
          confirmer();
        }, GRACE);

        // Filet : au-delà de 30 s on cesse d'attendre la réponse. La demande,
        // elle, a déjà été traitée côté Google — abandonner la lecture ne
        // l'annule pas.
        // 90 s et non 30 : la réponse ne sert plus qu'à corriger le message
        // quand la journée est pleine, personne n'attend devant. Autant lui
        // laisser le temps d'arriver — mesuré jusqu'à 29 s pour une requête
        // qui ne touche même pas à la feuille.
        var minuteur = null;
        var abandon = ('AbortController' in window) ? new AbortController() : null;
        if (abandon) minuteur = setTimeout(function () { abandon.abort(); }, 90000);

        // Google Apps Script ne répond pas aux requêtes de pré-vol CORS.
        // En envoyant du JSON avec le type text/plain, la requête reste
        // « simple » : aucun pré-vol n'est déclenché et l'envoi passe.
        var versSheets = endpoint.indexOf('script.google.com') !== -1;

        fetch(endpoint, {
          method: 'POST',
          headers: versSheets
            ? { 'Content-Type': 'text/plain;charset=utf-8' }
            : { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(data),
          // La demande part même si le visiteur ferme l'onglet aussitôt après
          // avoir vu la confirmation.
          keepalive: true,
          signal: abandon ? abandon.signal : undefined
        })
          .then(function (res) {
            if (!res.ok) throw new Error('Requête refusée : ' + res.status);
            return res.json().catch(function () { return { ok: true }; });
          })
          .then(function (corps) {
            repondu = true;
            // Apps Script répond toujours 200 : c'est le corps qui dit si
            // l'enregistrement a réussi.
            if (corps && corps.ok === false) {
              // Refus explicite du serveur (journée complète, champ invalide) :
              // son message est plus utile que le nôtre, on le montre tel quel.
              var refus = new Error(corps.message || 'refus du serveur');
              refus.duServeur = true;
              throw refus;
            }
            // Le serveur seul sait si la demande dépasse le quota du jour : sa
            // réponse corrige la confirmation déjà affichée, le cas échéant.
            if (corps && corps.reporte) pourDemain = true;
            // Réponse arrivée avant la confirmation optimiste : c'est ici que le
            // formulaire se vide. Arrivée après, il l'est déjà.
            if (!confirme) form.reset();
            // Réaffiché même si la confirmation est déjà là : entre-temps le
            // serveur a pu nous apprendre que la demande passe au lendemain.
            confirmer();
          })
          .catch(function (err) {
            repondu = true;
            if (err && err.name === 'AbortError') {
              // Le délai a expiré côté navigateur seulement : Google a exécuté
              // la demande de son côté. Si la confirmation est déjà affichée,
              // la démentir serait faux autant qu'inquiétant.
              if (confirme) return;
              setStatus("L'envoi prend plus de temps que prévu. Votre demande est probablement enregistrée — "
                + 'pour en avoir la confirmation, appelez-nous au 05 23 28 59 97.', 'bad');
              return;
            }
            // Un refus après coup dément la confirmation : on rend au visiteur
            // ce qu'il avait saisi, pour qu'il puisse réessayer demain.
            if (confirme) restaurer(data);
            if (err && err.duServeur) { setStatus(err.message, 'bad'); return; }
            setStatus("Désolé, l'envoi n'a pas abouti. Appelez-nous au 05 23 28 59 97 et nous fixons un créneau ensemble.", 'bad');
          })
          .finally(function () {
            clearTimeout(optimiste);
            if (minuteur) clearTimeout(minuteur);
            rendreLeBouton();
          });
      });
    }
  });
})();
