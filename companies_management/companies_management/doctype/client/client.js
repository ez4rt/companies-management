// Copyright (c) 2025, Berdyshev AV and contributors
// For license information, please see license.txt

frappe.ui.form.on('Client', {
  refresh(frm) {
    if (!$('link[href*="dadata-dropdown.css"]').length) {
      $('<link rel="stylesheet" type="text/css" href="/assets/companies_management/css/dadata-dropdown.css">').appendTo('head');
    }

    frm.add_custom_button(__('Получить адрес'), () => {
      if (!frm.doc.inn) {
        frappe.msgprint(__('Укажите ИНН'));
        return;
      }

      frappe.call({
        method: "companies_management.companies_management.doctype.client.client.get_address_by_inn",
        args: { inn: frm.doc.inn },
        callback: r => {
          const data = r?.message?.data;
          if (data && !data.error) {
            const hasData = data.name?.short_with_opf || data.inn || data.kpp || data.address?.value;
            if (hasData) {
              frm.set_value('name_client', data.name?.short_with_opf || frm.doc.name_client);
              frm.set_value('inn', data.inn || frm.doc.inn);
              frm.set_value('kpp', data.kpp || frm.doc.kpp);
              frm.set_value('address', data.address?.value || frm.doc.address);

              frappe.show_alert({
                message: __('Адрес получен:\n' + (data.address?.value || '')),
                indicator: 'green'
              });
            } else {
              frappe.show_alert({
                message: __('Данные не найдены, поля не изменены'),
                indicator: 'orange'
              });
            }
          } else {
            frappe.show_alert({
              message: __('Организация не найдена'),
              indicator: 'red'
            });
          }
        },
        error: err => {
          frappe.show_alert({
            message: __('Ошибка при получении данных'),
            indicator: 'red'
          });
          console.error('Ошибка вызова get_address_by_inn:', err);
        }
      });
    });

    setup_dadata_autocomplete(frm);
  }
});

function setup_dadata_autocomplete(frm) {
  const fields = ['name_client', 'inn'];

  remove_suggestions();

  fields.forEach(fieldname => setup_autocomplete(frm, fieldname));

  $(document).off('click.dadata-global').on('click.dadata-global', e => {
    if (!$(e.target).closest('.dadata-suggestions, .form-control').length) {
      remove_suggestions();
    }
  });
}

function remove_suggestions() {
  $('.dadata-suggestions').remove();
}

function setup_autocomplete(frm, fieldname) {
  const field = frm.fields_dict[fieldname];
  if (!field) return;

  const input = field.$input;
  if (!input) return;

  remove_suggestions();

  let timeoutId = null;
  let currentSuggestionIndex = -1;

  input.off('.dadata').on('input.dadata', function () {
    const query = $(this).val();

    clearTimeout(timeoutId);
    remove_suggestions();
    currentSuggestionIndex = -1;

    if (query && query.length >= 2) {
      timeoutId = setTimeout(() => {
        get_dadata_suggestions(frm, query, fieldname);
      }, 300);
    }
  });

  input.on('keydown.dadata', function (e) {
    const dropdown = $('.dadata-suggestions');
    if (!dropdown.length) return;

    const items = dropdown.find('.dadata-suggestion-item');
    if (!items.length) return;

    switch (e.keyCode) {
      case 40: 
        e.preventDefault();
        currentSuggestionIndex = Math.min(currentSuggestionIndex + 1, items.length - 1);
        highlight_suggestion(items, currentSuggestionIndex);
        scroll_to_active(dropdown, items.eq(currentSuggestionIndex));
        break;

      case 38: 
        e.preventDefault();
        currentSuggestionIndex = Math.max(currentSuggestionIndex - 1, -1);
        highlight_suggestion(items, currentSuggestionIndex);
        if (currentSuggestionIndex >= 0) {
          scroll_to_active(dropdown, items.eq(currentSuggestionIndex));
        }
        break;

      case 13: 
        if (currentSuggestionIndex >= 0) {
          e.preventDefault();
          $(items[currentSuggestionIndex]).trigger('click');
        }
        break;

      case 27: 
        dropdown.remove();
        currentSuggestionIndex = -1;
        break;
    }
  });
}

function scroll_to_active(container, activeItem) {
  if (!activeItem || !activeItem.length) return;

  const containerTop = container.scrollTop();
  const containerHeight = container.innerHeight();

  const itemTop = activeItem.position().top + containerTop;
  const itemHeight = activeItem.outerHeight();

  if (itemTop < containerTop) {
    container.scrollTop(itemTop);
  } else if (itemTop + itemHeight > containerTop + containerHeight) {
    container.scrollTop(itemTop + itemHeight - containerHeight);
  }
}

function highlight_suggestion(items, index) {
  items.removeClass('active');
  if (index >= 0 && index < items.length) {
    $(items[index]).addClass('active');
  }
}

function get_dadata_suggestions(frm, query, fieldname) {
  const field = frm.fields_dict[fieldname];
  if (!field) return;
  const input = field.$input;

  show_dropdown(input, 'loading', 'Поиск организаций...');

  frappe.call({
    method: "companies_management.companies_management.doctype.client.client.get_party_suggestions",
    args: { query },
    callback: r => {
      remove_suggestions();

      const suggestions = r.message?.suggestions || [];
      if (suggestions.length) {
        show_suggestions_dropdown(frm, suggestions, fieldname, query);
      } else {
        show_dropdown(input, 'no-results', 'Организации не найдены');
      }
    },
    error: () => {
      remove_suggestions();
      show_dropdown(input, 'error', 'Ошибка при получении данных');
    }
  });
}

function show_dropdown(input, type, message) {
  remove_suggestions();

  const dropdown = $('<div class="dadata-suggestions"></div>');
  const item = $(`<div class="dadata-${type}">${message}</div>`);
  dropdown.append(item);

  const fieldWrapper = input.closest('.form-group');
  if (fieldWrapper.css('position') === 'static') {
    fieldWrapper.css('position', 'relative');
  }
  fieldWrapper.append(dropdown);

  if (type !== 'loading') {
    setTimeout(() => {
      dropdown.fadeOut(300, () => dropdown.remove());
    }, 3000);
  }
}

function show_suggestions_dropdown(frm, suggestions, fieldname, query) {
  const field = frm.fields_dict[fieldname];
  if (!field) return;
  const input = field.$input;

  remove_suggestions();

  if (!suggestions.length) return;

  const dropdown = $('<div class="dadata-suggestions"></div>');

  suggestions.forEach(suggestion => {
    const item = $('<div class="dadata-suggestion-item"></div>');

    let displayName = suggestion.value || '';
    if (query && query.length >= 2) {
      displayName = highlight_text(displayName, query);
    }

    const mainDiv = $('<div class="dadata-suggestion-main"></div>').html(displayName);

    const details = [];
    if (suggestion.data) {
      if (suggestion.data.inn) details.push(`<span class="dadata-suggestion-inn">ИНН: ${suggestion.data.inn}</span>`);
      if (suggestion.data.kpp) details.push(`КПП: ${suggestion.data.kpp}`);
      if (suggestion.data.address?.value) {
        let addr = suggestion.data.address.value;
        if (addr.length > 60) addr = addr.substring(0, 60) + '...';
        details.push(`Адрес: ${addr}`);
      }
    }
    const detailsDiv = details.length ? $('<div class="dadata-suggestion-details"></div>').html(details.join(' • ')) : null;

    item.append(mainDiv);
    if (detailsDiv) item.append(detailsDiv);

    item.data('suggestion', suggestion);

    dropdown.append(item);
  });

  const fieldWrapper = input.closest('.form-group');
  if (fieldWrapper.css('position') === 'static') {
    fieldWrapper.css('position', 'relative');
  }
  fieldWrapper.append(dropdown);

  dropdown.off('click.dadata mouseenter.dadata').on('click.dadata', '.dadata-suggestion-item', function () {
    const suggestion = $(this).data('suggestion');
    select_suggestion(frm, suggestion);
    dropdown.remove();
  }).on('mouseenter.dadata', '.dadata-suggestion-item', function () {
    dropdown.find('.dadata-suggestion-item').removeClass('active');
    $(this).addClass('active');
  });

  input.off('blur.dadata').on('blur.dadata', () => {
    setTimeout(() => {
      if (!dropdown.is(':hover')) dropdown.remove();
    }, 200);
  });
}

function highlight_text(text, query) {
  if (!query || query.length < 2) return text;

  const escapedQuery = query.replace(/[.*+?^${}()|]\$\\$/g, '\\$&');
  const regex = new RegExp(`(${escapedQuery})`, 'gi');
  return text.replace(regex, '<span class="dadata-highlight">$1</span>');
}

function select_suggestion(frm, suggestion) {
  if (!suggestion?.data) return;

  const data = suggestion.data;

  if (data.name?.short_with_opf) frm.set_value('name_client', data.name.short_with_opf);
  if (data.inn) frm.set_value('inn', data.inn);
  if (data.kpp) frm.set_value('kpp', data.kpp);
  if (data.address?.value) frm.set_value('address', data.address.value);

  frappe.show_alert({
    message: __('Данные организации заполнены автоматически'),
    indicator: 'green'
  });
}