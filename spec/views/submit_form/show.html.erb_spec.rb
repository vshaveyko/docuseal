# frozen_string_literal: true

describe 'submit_form/show' do
  let(:account) { create(:account) }
  let(:author) { create(:user, account:) }
  let(:template) { create(:template, account:, author:, only_field_types: %w[text]) }
  let(:submission) { create(:submission, :with_submitters, template:, created_by_user: author) }
  let(:submitter) { submission.submitters.first }

  before do
    # Defined on ApplicationController (helper_method), which a view spec's
    # stand-in controller does not carry.
    view.singleton_class.define_method(:button_title) { |**| '' }
    view.singleton_class.define_method(:current_account) { nil }
    view.singleton_class.define_method(:form_link_host) { 'example.com' }
    view.singleton_class.define_method(:svg_icon) do |icon_name, **locals|
      render(partial: "icons/#{icon_name}", locals:)
    end

    ActiveStorage::Current.url_options = { host: 'example.com' }

    Submissions.preload_with_pages(submission)

    assign(:submitter, submitter)
    assign(:form_configs, Submitters::FormConfigs.call(submitter, []))
    assign(:attachments_index, {})

    render
  end

  # Page images load progressively (and lazily), so until an image arrives its
  # page area must say so instead of showing an empty white sheet.
  it 'renders every document page with a loading placeholder behind the image' do
    pages = Capybara.string(rendered).all('page-container')

    expect(pages).not_to be_empty

    pages.each do |page|
      expect(page['aria-busy']).to eq('true')
      expect(page['style']).to match(%r{aspect-ratio: \d+ / \d+})
      expect(page).to have_css("[data-target='page-container.placeholder'][role='status']",
                               text: 'Loading document...')
      expect(page).to have_css('img[width][height]')
    end
  end

  # The failed state is inert markup until retries run out, so a page that is
  # still loading never carries "could not be loaded" in its live content (it
  # showed before the stylesheet applied and to anything reading the page).
  it 'keeps the failed state with a retry button in an inert template for every page' do
    document = Nokogiri::HTML5(rendered)
    pages = document.css('page-container')

    expect(pages).not_to be_empty

    pages.each do |page|
      template = page.at_css("template[data-target='page-container.errorTemplate']")

      expect(template).to be_present

      error = template.children.find(&:element?)

      expect(error['role']).to eq('alert')
      expect(error.text).to include('This page could not be loaded.')
      expect(error.at_css("button[type='button']").text).to include('Try again')
    end

    page_text = pages.map { |page| page.xpath('.//text()[not(ancestor::template)]').map(&:text).join }.join

    expect(page_text).not_to include('could not be loaded')
  end
end
